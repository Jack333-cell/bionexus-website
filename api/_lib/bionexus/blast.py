"""NCBI BLAST via the URL API (submit -> poll -> fetch), parsed with Biopython.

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

PROGRAMS = {
    # program: (query type, {database: label})
    "blastn": ("dna", {"core_nt": "Core nucleotide (core_nt)", "refseq_rna": "RefSeq RNA",
                       "refseq_genomes": "RefSeq genomes"}),
    "blastp": ("protein", {"swissprot": "UniProtKB/Swiss-Prot", "refseq_protein": "RefSeq proteins",
                           "nr": "Non-redundant proteins (nr — slower)", "pdb": "Protein Data Bank (PDB)"}),
    "blastx": ("dna", {"swissprot": "UniProtKB/Swiss-Prot", "refseq_protein": "RefSeq proteins",
                       "nr": "Non-redundant proteins (nr — slower)"}),
    "tblastn": ("protein", {"core_nt": "Core nucleotide (core_nt)", "refseq_rna": "RefSeq RNA"}),
}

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
    return {"rid": rid_s, "wait": max(15, min(int(rtoe.group(1)) if rtoe else 30, 120)),
            "program": program, "database": database, "query_length": len(query.split("\n", 1)[1])}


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
        "rid": rid, "program": rec.application.lower(), "version": rec.version,
        "database": rec.database, "query_id": rec.query_id, "query_def": rec.query,
        "query_length": rec.query_length, "hits": hits, "hit_count": len(hits),
        "ncbi_url": f"https://blast.ncbi.nlm.nih.gov/Blast.cgi?CMD=Get&RID={rid}",
        "label": "database",
    }


def summary_for_ai(res: dict, top: int = 10) -> str:
    lines = [f"{res['version']} search of {res['database']} with a {res['query_length']}-letter query "
             f"({res['query_def'][:80]}). {res['hit_count']} hits returned."]
    for i, h in enumerate(res["hits"][:top], 1):
        lines.append(f"{i}. {h['accession']} {h['title'][:110]} | E-value {h['evalue']:.2g} | "
                     f"identity {h['identity_pct']}% | query cover {h['query_cover_pct']}% | bit score {h['bit_score']}")
    return "\n".join(lines)
