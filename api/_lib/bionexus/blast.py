"""BLAST searches: NCBI BLAST+ run by EMBL-EBI (default, fast) or NCBI's own BLAST URL API.

EMBL-EBI Job Dispatcher runs the same NCBI BLAST+ programs; it is used by default because
NCBI deprioritises searches from shared cloud IP addresses such as BioNexus's host.

NCBI usage rules followed here:
  * contact the server at most once every 10 seconds (enforced per server instance),
  * poll a single RID at most once a minute (enforced by the browser and the server),
  * send `tool` and `email` with every request.
Searches run on NCBI's servers; BioNexus only submits them and reads the results.
"""
from __future__ import annotations

import io
import os
import re
import threading
import time

import requests
from Bio.Blast import NCBIXML

URL = "https://blast.ncbi.nlm.nih.gov/Blast.cgi"
TOOL = "BioNexus"
MIN_GAP = 10.0       # seconds between any two NCBI BLAST contacts from this instance
POLL_GAP = 60.0      # seconds between status checks for one RID
HITLIST = 50
MAX_QUERY = 20_000   # characters; longer queries belong in stand-alone BLAST+

EBI_URL = "https://www.ebi.ac.uk/Tools/services/rest/ncbiblast"

# program: (query type, {database id: label}). "ebi:" = EMBL-EBI, "ncbi:" = NCBI.
PROGRAMS = {
    "blastn": ("dna", {
        "ebi:em_cds_std_hum": "Human coding sequences — ENA (fast)",
        "ebi:em_std_hum": "Human sequences — ENA (2–4 min)",
        "ebi:em_std_mus": "Mouse sequences — ENA",
        "ebi:em_std_pro": "Prokaryote sequences — ENA",
        "ebi:em_std_pln": "Plant sequences — ENA",
        "ebi:em_std_fun": "Fungi sequences — ENA",
        "ebi:em_std_vrl": "Viral sequences — ENA (slow)",
        "ncbi:core_nt": "NCBI core_nt — all organisms (NCBI queue, can be very slow)",
        "ncbi:refseq_rna": "NCBI RefSeq RNA (NCBI queue, can be very slow)",
    }),
    "blastp": ("protein", {
        "ebi:uniprotkb_swissprot": "UniProtKB/Swiss-Prot — reviewed (fast)",
        "ebi:uniprotkb_human": "UniProtKB human proteins",
        "ebi:uniref90": "UniRef90 clusters (broad coverage)",
        "ebi:pdb": "PDB protein structures",
        "ebi:afdb": "AlphaFold DB predicted structures",
        "ncbi:nr": "NCBI nr (NCBI queue, can be very slow)",
    }),
    "blastx": ("dna", {
        "ebi:uniprotkb_swissprot": "UniProtKB/Swiss-Prot — reviewed (fast)",
        "ebi:uniprotkb_human": "UniProtKB human proteins",
        "ebi:uniref90": "UniRef90 clusters (broad coverage)",
        "ebi:pdb": "PDB protein structures",
    }),
    "tblastn": ("protein", {
        "ebi:em_cds_std_hum": "Human coding sequences — ENA (fast)",
        "ebi:em_std_hum": "Human sequences — ENA (2–4 min)",
        "ebi:em_std_pro": "Prokaryote sequences — ENA",
        "ebi:em_std_vrl": "Viral sequences — ENA (slow)",
    }),
}
DEFAULT_DB = {p: next(iter(dbs)) for p, (_, dbs) in PROGRAMS.items()}
EBI_JOB_RE = r"^ncbiblast-[A-Za-z0-9-]{10,80}$"


def is_ebi(job: str) -> bool:
    return job.startswith("ncbiblast-")


_lock = threading.Lock()
_last_contact = 0.0
_last_poll: dict[str, float] = {}


class BlastError(RuntimeError):
    pass


class NotReady(RuntimeError):
    def __init__(self, status: str, wait: int):
        super().__init__(status)
        self.status, self.wait = status, wait


def _email() -> str:
    return os.getenv("NCBI_EMAIL") or "hello@bionexus.co.ke"


def _contact(method: str, **kw) -> requests.Response:
    """Send one request to NCBI BLAST, spacing requests at least MIN_GAP seconds apart."""
    global _last_contact
    with _lock:
        wait = MIN_GAP - (time.time() - _last_contact)
        if wait > 0:
            time.sleep(wait)
        _last_contact = time.time()
    r = requests.request(method, URL, timeout=40, **kw)
    r.raise_for_status()
    return r


def clean_query(text: str, qtype: str) -> str:
    """Accept raw sequence or FASTA (first record only); return FASTA text for NCBI."""
    text = (text or "").strip()
    if not text:
        raise BlastError("No query sequence provided.")
    if text.startswith(">"):
        lines = text.splitlines()
        header = lines[0][1:].strip() or "query"
        body = []
        for ln in lines[1:]:
            if ln.startswith(">"):
                break
            body.append(ln)
        seq = "".join(body)
    else:
        header, seq = "query", text
    seq = re.sub(r"[\s\d]", "", seq).upper().rstrip("*")
    if not seq:
        raise BlastError("The query sequence is empty.")
    if qtype == "dna":
        seq = seq.replace("U", "T")
        bad = sorted(set(seq) - set("ACGTRYSWKMBDHVN-"))
        if bad:
            raise BlastError(f"Invalid nucleotide characters: {', '.join(bad)}. For a protein query use blastp or tblastn.")
        if len(seq) < 11:
            raise BlastError("Nucleotide queries need at least 11 bases.")
    else:
        bad = sorted(set(seq) - set("ACDEFGHIKLMNPQRSTVWYBZXUO-"))
        if bad:
            raise BlastError(f"Invalid amino-acid characters: {', '.join(bad)}.")
        if set(seq) <= set("ACGTUN"):
            raise BlastError("This looks like a nucleotide sequence — use blastn or blastx.")
        if len(seq) < 3:
            raise BlastError("Protein queries need at least 3 residues.")
    if len(seq) > MAX_QUERY:
        raise BlastError(f"Queries longer than {MAX_QUERY:,} characters aren't supported on the web; use stand-alone BLAST+.")
    return f">{header[:80]}\n{seq}"


def submit(program: str, database: str, text: str, expect: float = 0.05, megablast: bool = True) -> dict:
    if program not in PROGRAMS:
        raise BlastError(f"Unknown program {program}.")
    qtype, dbs = PROGRAMS[program]
    if database not in dbs:
        raise BlastError(f"{database} is not available for {program}.")
    query = clean_query(text, qtype)
    provider, db = database.split(":", 1)
    if provider == "ebi":
        return _submit_ebi(program, qtype, db, query, expect)
    database = db
    data = {
        "CMD": "Put", "PROGRAM": program, "DATABASE": database, "QUERY": query,
        "EXPECT": str(expect), "HITLIST_SIZE": str(HITLIST), "FORMAT_TYPE": "XML",
        "tool": TOOL, "email": _email(),
    }
    if program == "blastn" and megablast:
        data["MEGABLAST"] = "on"
    r = _contact("POST", data=data)
    rid = re.search(r"RID = (\S+)", r.text)
    rtoe = re.search(r"RTOE = (\d+)", r.text)
    if not rid:
        msg = re.search(r'<div class="error msInf">(.*?)</div>', r.text, re.S)
        raise BlastError("NCBI did not accept the search." + (f" {re.sub('<[^>]+>', '', msg.group(1)).strip()}" if msg else ""))
    rid_s = rid.group(1)
    _last_poll[rid_s] = time.time()
    return {"rid": rid_s, "wait": max(15, min(int(rtoe.group(1)) if rtoe else 30, 120)), "provider": "ncbi",
            "program": program, "database": database, "query_length": len(query.split("\n", 1)[1])}


# ---------------------------------------------------------------- EMBL-EBI
EBI_EXPECT = ["1e-200", "1e-100", "1e-50", "1e-10", "1e-5", "1e-4", "1e-3", "1e-2", "1e-1", "1.0", "10", "100", "1000"]


def ebi_expect(expect: float) -> str:
    """EMBL-EBI accepts fixed E-value steps: use the smallest step that is at least the requested value."""
    for v in EBI_EXPECT:
        if float(v) >= expect * (1 - 1e-9):
            return v
    return EBI_EXPECT[-1]


def _submit_ebi(program: str, qtype: str, db: str, query: str, expect: float) -> dict:
    data = {"email": _email(), "program": program, "stype": "dna" if qtype == "dna" else "protein",
            "database": db, "sequence": query, "exp": ebi_expect(expect), "alignments": str(HITLIST), "scores": str(HITLIST),
            "title": "BioNexus"}
    r = requests.post(f"{EBI_URL}/run", data=data, headers={"Accept": "text/plain"}, timeout=40)
    if r.status_code != 200 or not re.match(EBI_JOB_RE, r.text.strip()):
        msg = re.sub("<[^>]+>", " ", r.text)[:300].strip()
        raise BlastError(f"EMBL-EBI did not accept the search. {msg}")
    return {"rid": r.text.strip(), "wait": 5, "provider": "ebi", "program": program, "database": db,
            "expect_used": float(data["exp"]),
            "query_length": len(query.split("\n", 1)[1])}


def status_ebi(job: str) -> str:
    """RUNNING, QUEUED, FINISHED, ERROR, FAILURE or NOT_FOUND."""
    r = requests.get(f"{EBI_URL}/status/{job}", headers={"Accept": "text/plain"}, timeout=20)
    return r.text.strip() or "NOT_FOUND"


def fetch_ebi(job: str) -> dict:
    r = requests.get(f"{EBI_URL}/result/{job}/json", timeout=40)
    r.raise_for_status()
    d = r.json()
    qlen = d.get("query_len") or 1
    hits = []
    for h in d.get("hits", [])[:HITLIST]:
        hsps = h.get("hit_hsps") or []
        if not hsps:
            continue
        hsp = hsps[0]
        covered = sum(abs(x["hsp_query_to"] - x["hsp_query_from"]) + 1 for x in hsps)
        hits.append({
            "accession": h.get("hit_acc", ""),
            "title": re.sub(r"\s+OS=.*$", "", h.get("hit_desc") or h.get("hit_def") or "")[:200],
            "organism": h.get("hit_os") or h.get("hit_uni_os") or "",
            "url": h.get("hit_url", ""),
            "length": h.get("hit_len", 0),
            "evalue": float(hsp["hsp_expect"]),
            "bit_score": round(float(hsp["hsp_bit_score"]), 1),
            "identity_pct": round(float(hsp["hsp_identity"]), 2),
            "positives_pct": round(float(hsp.get("hsp_positive") or hsp["hsp_identity"]), 2),
            "gaps": hsp.get("hsp_gaps") or 0,
            "align_length": hsp["hsp_align_len"],
            "query_cover_pct": round(min(100.0, 100 * covered / qlen), 1),
            "query_range": [hsp["hsp_query_from"], hsp["hsp_query_to"]],
            "subject_range": [hsp["hsp_hit_from"], hsp["hsp_hit_to"]],
            "alignment": {"query": hsp.get("hsp_qseq", "")[:120], "match": hsp.get("hsp_mseq", "")[:120],
                          "subject": hsp.get("hsp_hseq", "")[:120]},
        })
    dbs = ", ".join(x.get("name", "") for x in d.get("dbs", [])) or d.get("database", "")
    return {
        "rid": job, "provider": "ebi", "program": d.get("program", ""), "version": d.get("version", "BLAST+"),
        "database": dbs, "query_id": d.get("query_def", ""), "query_def": d.get("query_def", ""),
        "query_length": qlen, "hits": hits, "hit_count": len(hits),
        "ncbi_url": f"https://www.ebi.ac.uk/jdispatcher/sss/ncbiblast/summary?jobId={job}",
        "label": "database",
    }


def status(rid: str) -> str:
    """WAITING, READY, FAILED or UNKNOWN (NCBI SearchInfo)."""
    since = time.time() - _last_poll.get(rid, 0)
    if since < POLL_GAP:
        raise NotReady("WAITING", int(POLL_GAP - since) + 1)
    _last_poll[rid] = time.time()
    r = _contact("GET", params={"CMD": "Get", "FORMAT_OBJECT": "SearchInfo", "RID": rid,
                                "tool": TOOL, "email": _email()})
    m = re.search(r"Status=(\w+)", r.text)
    return m.group(1) if m else "UNKNOWN"


def fetch(rid: str) -> dict:
    r = _contact("GET", params={"CMD": "Get", "FORMAT_TYPE": "XML", "RID": rid,
                                "tool": TOOL, "email": _email()})
    try:
        rec = NCBIXML.read(io.StringIO(r.text))
    except Exception as e:  # noqa: BLE001
        raise BlastError("Could not read the BLAST results from NCBI.") from e
    return parse(rec, rid)


def parse(rec, rid: str) -> dict:
    qlen = rec.query_length or 1
    hits = []
    for aln in rec.alignments[:HITLIST]:
        hsp = aln.hsps[0]
        covered = sum(abs(h.query_end - h.query_start) + 1 for h in aln.hsps)
        title = aln.hit_def or aln.title
        org = re.search(r"\[([^\[\]]+)\]\s*$", title)
        hits.append({
            "accession": aln.accession,
            "title": title[:200],
            "url": "",
            "organism": org.group(1) if org else "",
            "length": aln.length,
            "evalue": hsp.expect,
            "bit_score": round(hsp.bits, 1),
            "identity_pct": round(100 * hsp.identities / hsp.align_length, 2),
            "positives_pct": round(100 * (hsp.positives or hsp.identities) / hsp.align_length, 2),
            "gaps": hsp.gaps or 0,
            "align_length": hsp.align_length,
            "query_cover_pct": round(min(100.0, 100 * covered / qlen), 1),
            "query_range": [hsp.query_start, hsp.query_end],
            "subject_range": [hsp.sbjct_start, hsp.sbjct_end],
            "alignment": {"query": hsp.query[:120], "match": hsp.match[:120], "subject": hsp.sbjct[:120]},
        })
    return {
        "rid": rid, "provider": "ncbi", "program": rec.application.lower(), "version": rec.version,
        "database": rec.database, "query_id": rec.query_id, "query_def": rec.query,
        "query_length": rec.query_length, "hits": hits, "hit_count": len(hits),
        "ncbi_url": f"https://blast.ncbi.nlm.nih.gov/Blast.cgi?CMD=Get&RID={rid}",
        "label": "database",
    }


def summary_for_ai(res: dict, top: int = 10) -> str:
    lines = [f"{res['version']} ({'run by EMBL-EBI' if res.get('provider') == 'ebi' else 'NCBI'}) search of {res['database']} with a {res['query_length']}-letter query "
             f"({res['query_def'][:80]}). {res['hit_count']} hits returned."]
    for i, h in enumerate(res["hits"][:top], 1):
        lines.append(f"{i}. {h['accession']} {h['title'][:110]} | E-value {h['evalue']:.2g} | "
                     f"identity {h['identity_pct']}% | query cover {h['query_cover_pct']}% | bit score {h['bit_score']}")
    return "\n".join(lines)
