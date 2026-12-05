"""Stage 2 lookups: Ensembl (genes, Variant Effect Predictor), AlphaFold DB, InterPro (+ InterProScan)
and Reactome.

Every value comes from the database or tool named; BioNexus only reshapes it for display and computes
simple summaries (counts, bands) that are labelled as such.
"""
from __future__ import annotations

import re

import requests

from .dbs import ACC_RE, LookupError_, UA, uniprot_search

TIMEOUT = 40
JSON = {**UA, "Accept": "application/json"}


def _json(url: str, params: dict | None = None, timeout: int = TIMEOUT, what: str = "The database"):
    try:
        r = requests.get(url, params=params, headers=JSON, timeout=timeout)
    except requests.RequestException:
        raise LookupError_(f"{what} didn't respond. Try again in a minute.")
    if r.status_code == 404:
        return None
    if r.status_code == 400:
        try:
            msg = r.json().get("error", "")
        except ValueError:
            msg = ""
        raise LookupError_(f"{what} couldn't read that input. {msg}".strip())
    if r.status_code == 429:
        raise LookupError_(f"{what} is busy (rate limit). Wait a few seconds and try again.")
    r.raise_for_status()
    return r.json()


def resolve_uniprot(q: str, organism: str = "") -> str:
    """UniProt accession for an accession, gene or protein name (reviewed entries first)."""
    q = q.strip()
    if not q:
        raise LookupError_("Type a UniProt accession or gene name, e.g. P69905 or HBA1.")
    if ACC_RE.match(q):
        return q.upper().split("-")[0]
    hits = uniprot_search(f"gene_exact:{q}" if re.fullmatch(r"[A-Za-z0-9-]{2,15}", q) else q, organism or "9606")
    if not hits:
        hits = uniprot_search(q, organism)
    if not hits:
        raise LookupError_(f"No reviewed UniProt entry found for '{q}'. Try the UniProt accession instead.")
    return hits[0]["accession"]


# ---------------------------------------------------------------- Ensembl
ENSEMBL = "https://rest.ensembl.org"
ENS_ID = re.compile(r"^ENS[A-Z]*[GTP]\d{11}(\.\d+)?$", re.I)
ORTHO_SPECIES = {"mus_musculus": "Mouse", "rattus_norvegicus": "Rat", "danio_rerio": "Zebrafish",
                 "gallus_gallus": "Chicken", "drosophila_melanogaster": "Fruit fly", "caenorhabditis_elegans": "C. elegans",
                 "saccharomyces_cerevisiae": "Yeast", "homo_sapiens": "Human"}


def ensembl_gene(q: str, species: str = "homo_sapiens") -> dict:
    q = q.strip()
    species = (species or "homo_sapiens").strip().lower().replace(" ", "_")
    if not q:
        raise LookupError_("Type a gene symbol or Ensembl ID, e.g. BRCA1 or ENSG00000012048.")
    if ENS_ID.match(q):
        g = _json(f"{ENSEMBL}/lookup/id/{q.split('.')[0]}", {"expand": 1}, what="Ensembl")
    else:
        g = _json(f"{ENSEMBL}/lookup/symbol/{species}/{q}", {"expand": 1}, what="Ensembl")
    if not g:
        raise LookupError_(f"Ensembl has no gene '{q}' in {species.replace('_', ' ')}.")
    if g.get("object_type") == "Transcript":
        g = _json(f"{ENSEMBL}/lookup/id/{g['Parent']}", {"expand": 1}, what="Ensembl")
    tx = []
    for t in g.get("Transcript", []):
        tr = t.get("Translation") or {}
        tx.append({"id": t["id"], "name": t.get("display_name", ""), "biotype": t.get("biotype", ""),
                   "length": t.get("length"), "exons": len(t.get("Exon", [])), "protein": tr.get("id", ""),
                   "protein_length": tr.get("length"), "canonical": bool(t.get("is_canonical"))})
    tx.sort(key=lambda t: (not t["canonical"], t["biotype"] != "protein_coding", -(t["length"] or 0)))
    ortho = []
    try:
        targets = [s for s in ORTHO_SPECIES if s != g.get("species")]
        h = _json(f"{ENSEMBL}/homology/id/{g['species']}/{g['id']}",
                  {"type": "orthologues", "format": "condensed", "target_species": targets}, what="Ensembl Compara")
        for d in (h or {}).get("data", []):
            for o in d.get("homologies", []):
                ortho.append({"species": ORTHO_SPECIES.get(o["species"], o["species"]), "id": o["id"],
                              "type": o["type"].replace("ortholog_", "").replace("2", " to ")})
    except LookupError_:
        pass
    desc = re.sub(r"\s*\[Source:.*\]$", "", g.get("description") or "")
    return {
        "id": g["id"], "symbol": g.get("display_name", ""), "description": desc, "biotype": g.get("biotype", ""),
        "species": g.get("species", species), "assembly": g.get("assembly_name", ""),
        "location": f"{g.get('seq_region_name')}:{g.get('start'):,}-{g.get('end'):,}", "strand": g.get("strand"),
        "length_bp": (g.get("end", 0) - g.get("start", 0) + 1), "canonical_transcript": g.get("canonical_transcript", ""),
        "transcripts": tx, "orthologues": ortho,
        "url": f"https://www.ensembl.org/{g.get('species', species).capitalize()}/Gene/Summary?g={g['id']}",
        "source": "Ensembl REST API",
    }


VEP_RE_REGION = re.compile(r"^(?:chr)?([0-9XYMT]{1,2})[:\s_-]+(\d+)[:\s_-]+([ACGT]+)[:\s_>/-]+([ACGT]+)$", re.I)


def ensembl_vep(q: str) -> dict:
    """Ensembl Variant Effect Predictor for an rsID, HGVS or chr:pos:ref:alt (human, GRCh38)."""
    q = q.strip()
    params = {"canonical": 1, "hgvs": 1, "mane": 1, "sift": "b", "polyphen": "b", "af_gnomadg": 1, "variant_class": 1}
    if re.fullmatch(r"rs\d+", q, re.I):
        url = f"{ENSEMBL}/vep/human/id/{q}"
    elif (m := VEP_RE_REGION.match(q)):
        ch, pos, ref, alt = m.groups()
        end = int(pos) + len(ref) - 1
        url = f"{ENSEMBL}/vep/human/region/{ch.upper()}:{pos}-{end}:1/{alt.upper()}"
    elif ":" in q and re.search(r"[cgpn]\.", q):
        url = f"{ENSEMBL}/vep/human/hgvs/{q}"
    else:
        raise LookupError_("Give a variant as an rsID (rs334), HGVS (ENST00000335295.4:c.20A>T) or chr:pos:ref:alt (11:5227002:T:A).")
    data = _json(url, params, timeout=60, what="Ensembl VEP")
    if not data:
        raise LookupError_("Ensembl VEP returned no result for that variant.")
    v = data[0]
    cons = []
    for t in v.get("transcript_consequences", []):
        cons.append({"gene": t.get("gene_symbol", ""), "transcript": t.get("transcript_id", ""), "canonical": bool(t.get("canonical")),
                     "mane": t.get("mane_select", ""), "consequence": ", ".join(t.get("consequence_terms", [])), "impact": t.get("impact", ""),
                     "allele": t.get("variant_allele", ""), "hgvsc": t.get("hgvsc", ""), "hgvsp": t.get("hgvsp", ""),
                     "amino_acids": t.get("amino_acids", ""), "codons": t.get("codons", ""),
                     "sift": f"{t['sift_prediction']} ({t.get('sift_score')})" if t.get("sift_prediction") else "",
                     "polyphen": f"{t['polyphen_prediction']} ({t.get('polyphen_score')})" if t.get("polyphen_prediction") else ""})
    rank = {"HIGH": 0, "MODERATE": 1, "LOW": 2, "MODIFIER": 3}
    cons.sort(key=lambda c: (rank.get(c["impact"], 4), not c["canonical"], not c["gene"]))
    colo = []
    for c in v.get("colocated_variants", []):
        freqs = c.get("frequencies") or {}
        af = {a: f.get("gnomadg") for a, f in freqs.items() if f.get("gnomadg") is not None}
        colo.append({"id": c.get("id", ""), "clin_sig": ", ".join(c.get("clin_sig", [])), "gnomad_af": af,
                     "somatic": bool(c.get("somatic")), "pubmed": c.get("pubmed", [])[:10]})
    return {
        "input": v.get("input", q), "id": v.get("id", ""), "most_severe": v.get("most_severe_consequence", ""),
        "location": f"{v.get('seq_region_name')}:{v.get('start')}-{v.get('end')}", "alleles": v.get("allele_string", ""),
        "assembly": v.get("assembly_name", "GRCh38"), "variant_class": v.get("variant_class", ""),
        "consequences": cons[:40], "n_consequences": len(cons), "colocated": colo[:15],
        "url": f"https://www.ensembl.org/Homo_sapiens/Variation/Explore?v={v.get('id')}" if str(v.get("id", "")).startswith("rs") else "",
        "source": "Ensembl Variant Effect Predictor (REST)",
    }


# ---------------------------------------------------------------- AlphaFold DB
AFDB = "https://alphafold.ebi.ac.uk"
PLDDT_BANDS = [("Very high (≥90)", 90, 101), ("Confident (70–90)", 70, 90), ("Low (50–70)", 50, 70), ("Very low (<50)", 0, 50)]


def alphafold(q: str, organism: str = "") -> dict:
    acc = resolve_uniprot(q, organism)
    data = _json(f"{AFDB}/api/prediction/{acc}", what="AlphaFold DB")
    if not data:
        raise LookupError_(f"AlphaFold DB has no predicted structure for {acc}.")
    m = data[0]
    try:
        pdb = requests.get(m["pdbUrl"], timeout=TIMEOUT, headers=UA).text
    except requests.RequestException:
        raise LookupError_("Couldn't download the AlphaFold model. Try again in a minute.")
    plddt = []
    for line in pdb.splitlines():
        if line.startswith("ATOM") and line[12:16].strip() == "CA":
            plddt.append(round(float(line[60:66]), 2))
    n = len(plddt) or 1
    bands = [{"band": name, "residues": sum(lo <= p < hi for p in plddt), "fraction": round(sum(lo <= p < hi for p in plddt) / n, 3)}
             for name, lo, hi in PLDDT_BANDS]
    return {
        "accession": acc, "entry": m.get("entryId", ""), "name": m.get("uniprotDescription", ""), "gene": m.get("gene", ""),
        "organism": m.get("organismScientificName", ""), "length": len(plddt), "version": m.get("latestVersion"),
        "created": (m.get("modelCreatedDate") or "")[:10], "mean_plddt": round(sum(plddt) / n, 2) if plddt else None,
        "plddt": plddt, "bands": bands, "pdb_url": m.get("pdbUrl"), "cif_url": m.get("cifUrl"), "pae_image": m.get("paeImageUrl"),
        "url": f"{AFDB}/entry/{acc}", "source": "AlphaFold Protein Structure Database (EMBL-EBI / Google DeepMind), CC BY 4.0",
    }


# ---------------------------------------------------------------- InterPro
INTERPRO = "https://www.ebi.ac.uk/interpro/api"


def interpro(q: str, organism: str = "") -> dict:
    acc = resolve_uniprot(q, organism)
    prot = _json(f"{INTERPRO}/protein/uniprot/{acc}", what="InterPro")
    if not prot:
        raise LookupError_(f"InterPro has no record for {acc}.")
    meta = prot.get("metadata", {})
    data = _json(f"{INTERPRO}/entry/interpro/protein/uniprot/{acc}", {"page_size": 200}, what="InterPro") or {"results": []}
    entries = []
    for e in data.get("results", []):
        md = e["metadata"]
        locs = []
        for p in e.get("proteins", []):
            for l in p.get("entry_protein_locations") or []:
                for f in l.get("fragments", []):
                    locs.append([f["start"], f["end"]])
        members = [f"{db}:{k}" for db, d in (md.get("member_databases") or {}).items() for k in d]
        entries.append({"accession": md["accession"], "name": md.get("name", ""), "type": md.get("type", ""),
                        "locations": locs, "members": members[:8],
                        "go": [{"id": g["identifier"], "name": g["name"], "aspect": g["category"]["name"]} for g in (md.get("go_terms") or [])]})
    order = {"family": 0, "domain": 1, "homologous_superfamily": 2, "repeat": 3, "conserved_site": 4, "active_site": 5, "binding_site": 6, "ptm": 7}
    entries.sort(key=lambda e: (order.get(e["type"], 9), e["locations"][0][0] if e["locations"] else 0))
    return {"accession": acc, "name": meta.get("name", ""), "organism": (meta.get("source_organism") or {}).get("scientificName", ""),
            "length": meta.get("length"), "entries": entries, "url": f"https://www.ebi.ac.uk/interpro/protein/UniProt/{acc}/",
            "source": "InterPro REST API (EMBL-EBI)"}


IPR_URL = "https://www.ebi.ac.uk/Tools/services/rest/iprscan5"
IPR_JOB_RE = re.compile(r"^iprscan5-[A-Za-z0-9-]{10,80}$")


def interproscan_submit(seq: str, email: str) -> str:
    s = re.sub(r"^>.*$", "", seq.strip(), flags=re.M)
    s = re.sub(r"[\s\d*]", "", s).upper()
    if len(s) < 10:
        raise LookupError_("Paste a protein sequence of at least 10 amino acids.")
    if len(s) > 4000:
        raise LookupError_("InterProScan here accepts up to 4,000 amino acids.")
    if re.search(r"[^ACDEFGHIKLMNPQRSTVWYXBZUO]", s):
        raise LookupError_("That doesn't look like a protein sequence (only amino-acid letters are allowed).")
    if set(s) <= set("ACGTUN"):
        raise LookupError_("That looks like DNA. InterProScan needs a protein sequence — translate it first in the DNA tool.")
    r = requests.post(f"{IPR_URL}/run", data={"email": email, "sequence": f">query\n{s}", "goterms": "true", "pathways": "false",
                                               "stype": "p"}, headers={"Accept": "text/plain"}, timeout=40)
    job = r.text.strip()
    if r.status_code != 200 or not IPR_JOB_RE.match(job):
        raise LookupError_("EMBL-EBI did not accept the InterProScan job. Try again in a minute.")
    return job


def interproscan_status(job: str) -> str:
    if not IPR_JOB_RE.match(job):
        raise LookupError_("Unknown job ID.")
    r = requests.get(f"{IPR_URL}/status/{job}", headers={"Accept": "text/plain"}, timeout=20)
    return r.text.strip()


def interproscan_result(job: str) -> dict:
    if not IPR_JOB_RE.match(job):
        raise LookupError_("Unknown job ID.")
    r = requests.get(f"{IPR_URL}/result/{job}/json", timeout=60)
    r.raise_for_status()
    res = (r.json().get("results") or [{}])[0]
    seq = res.get("sequence", "")
    hits = []
    for m in res.get("matches", []):
        sig = m.get("signature", {})
        entry = sig.get("entry") or {}
        locs = [[l["start"], l["end"]] for l in m.get("locations", [])]
        hits.append({"signature": sig.get("accession", ""), "signature_name": sig.get("name") or sig.get("description") or "",
                     "library": (sig.get("signatureLibraryRelease") or {}).get("library", ""),
                     "accession": entry.get("accession", ""), "name": entry.get("name") or entry.get("description") or "",
                     "type": (entry.get("type") or "").lower(), "locations": locs, "evalue": m.get("evalue"),
                     "go": [{"id": g["id"], "name": g["name"], "aspect": g.get("category", "")} for g in (entry.get("goXRefs") or [])]})
    hits.sort(key=lambda h: (h["accession"] == "", h["locations"][0][0] if h["locations"] else 0))
    return {"job": job, "length": len(seq), "matches": hits, "source": "InterProScan 5 run by EMBL-EBI Job Dispatcher"}


# ---------------------------------------------------------------- Reactome
REACTOME = "https://reactome.org/ContentService"
ST_ID = re.compile(r"^R-[A-Z]{3}-\d+(\.\d+)?$")
_TAG = re.compile(r"<[^>]+>")


def reactome_search(q: str, species: str = "Homo sapiens") -> dict:
    q = q.strip()
    if not q:
        raise LookupError_("Type a pathway topic (apoptosis), a gene (TP53) or a Reactome ID (R-HSA-109581).")
    if ST_ID.match(q.upper()):
        return {"mode": "id", "results": [{"id": q.upper(), "name": "", "species": species, "summary": ""}]}
    # A gene symbol or accession: list the pathways that contain it.
    if ACC_RE.match(q) or re.fullmatch(r"[A-Z0-9-]{2,12}", q):
        try:
            acc = resolve_uniprot(q, "9606" if species == "Homo sapiens" else species)
            taxon = "9606" if species == "Homo sapiens" else species
            m = _json(f"{REACTOME}/data/mapping/UniProt/{acc}/pathways", {"species": taxon}, what="Reactome")
            if m:
                return {"mode": "gene", "gene": q.upper(), "accession": acc,
                        "results": [{"id": x["stId"], "name": x["displayName"], "species": x.get("speciesName", species), "summary": ""} for x in m]}
        except LookupError_:
            pass
    s = _json(f"{REACTOME}/search/query", {"query": q, "species": species, "types": "Pathway", "cluster": "true", "rows": 30}, what="Reactome")
    out = []
    for grp in (s or {}).get("results", []):
        for e in grp.get("entries", []):
            out.append({"id": e["stId"], "name": _TAG.sub("", e.get("name", "")), "species": ", ".join(e.get("species", [])),
                        "summary": _TAG.sub("", e.get("summation", ""))[:240]})
    return {"mode": "text", "results": out[:30]}


def reactome_pathway(st_id: str) -> dict:
    st_id = st_id.strip().upper()
    if not ST_ID.match(st_id):
        raise LookupError_("Reactome IDs look like R-HSA-109581.")
    d = _json(f"{REACTOME}/data/query/{st_id}", what="Reactome")
    if not d:
        raise LookupError_(f"Reactome has no pathway {st_id}.")
    parts = _json(f"{REACTOME}/data/participants/{st_id}/referenceEntities", what="Reactome") or []
    genes = sorted({(p.get("name") or [p.get("identifier")])[0] for p in parts if p.get("databaseName") == "UniProt"})
    chems = sorted({(p.get("name") or [p.get("identifier")])[0] for p in parts if p.get("databaseName") == "ChEBI"})
    refs = [{"title": r.get("title", ""), "journal": r.get("journal", ""), "year": r.get("year"), "pmid": r.get("pubMedIdentifier")}
            for r in d.get("literatureReference", []) if r.get("schemaClass") == "LiteratureReference"]
    return {
        "id": st_id, "name": d.get("displayName", ""), "species": d.get("speciesName", ""),
        "summary": " ".join(_TAG.sub("", s.get("text", "")) for s in d.get("summation", [])),
        "has_diagram": bool(d.get("hasDiagram")), "is_disease": bool(d.get("isInDisease")),
        "subpathways": [{"id": e.get("stId"), "name": e.get("displayName"), "type": e.get("schemaClass")} for e in d.get("hasEvent", [])][:60],
        "genes": genes, "chemicals": chems[:80], "references": refs[:12],
        "diagram_png": f"{REACTOME}/exporter/diagram/{st_id}.png?quality=7&diagramProfile=Modern",
        "url": f"https://reactome.org/PathwayBrowser/#/{st_id}", "source": "Reactome Content Service (CC BY 4.0)",
    }


# ---------------------------------------------------------------- IEDB (epitope database records)
IEDB = "https://query-api.iedb.org"


def iedb_epitopes(q: str, kind: str = "all", organism: str = "") -> dict:
    """Experimentally tested epitopes for a protein antigen, from the IEDB database (query API).

    Only database records are shown. IEDB's prediction tools (e.g. NetMHCpan) are free for
    academic/non-profit use only, so BioNexus links to them instead of running them.
    """
    acc = resolve_uniprot(q, organism)
    params = {"parent_source_antigen_iris": f"cs.{{UNIPROT:{acc}}}", "limit": 1000, "order": "structure_id",
              "select": "structure_id,linear_sequence,structure_type,curated_source_antigens,qualitative_measures,"
                        "mhc_allele_names,mhc_classes,host_organism_names,disease_names,tcell_ids,bcell_ids,elution_ids,reference_ids"}
    if kind == "tcell":
        params["tcell_ids"] = "not.is.null"
    elif kind == "bcell":
        params["bcell_ids"] = "not.is.null"
    try:
        r = requests.get(f"{IEDB}/epitope_search", params=params, headers={**JSON, "Prefer": "count=exact"}, timeout=60)
    except requests.RequestException:
        raise LookupError_("The IEDB didn't respond. Try again in a minute.")
    r.raise_for_status()
    total = int((r.headers.get("Content-Range", "/0").split("/")[-1] or 0) or 0)
    uni = requests.get(f"https://rest.uniprot.org/uniprotkb/{acc}.json", params={"fields": "length,protein_name,organism_name,sequence"},
                       headers=UA, timeout=TIMEOUT).json()
    length = uni.get("sequence", {}).get("length") or 0
    name = (uni.get("proteinDescription", {}).get("recommendedName") or {}).get("fullName", {}).get("value", "")
    eps, cover_t, cover_b = [], [0] * (length + 1), [0] * (length + 1)
    for e in r.json():
        ant = next((a for a in (e.get("curated_source_antigens") or []) if (a.get("accession") or "").split(".")[0] == acc), {})
        s, en = ant.get("starting_position"), ant.get("ending_position")
        pos = bool(e.get("qualitative_measures")) and any(m.startswith("Positive") for m in e["qualitative_measures"])
        t, b = bool(e.get("tcell_ids")), bool(e.get("bcell_ids"))
        if s and en and pos and length:
            for i in range(max(1, s), min(length, en) + 1):
                if t:
                    cover_t[i] += 1
                if b:
                    cover_b[i] += 1
        eps.append({"id": e["structure_id"], "sequence": e.get("linear_sequence") or "", "type": e.get("structure_type", ""),
                    "start": s, "end": en, "positive": pos, "tcell": t, "bcell": b, "elution": bool(e.get("elution_ids")),
                    "mhc": (e.get("mhc_allele_names") or [])[:6], "mhc_class": e.get("mhc_classes") or [],
                    "hosts": (e.get("host_organism_names") or [])[:4], "diseases": (e.get("disease_names") or [])[:4],
                    "references": len(e.get("reference_ids") or [])})
    eps.sort(key=lambda x: (not x["positive"], -x["references"], x["start"] or 0))
    return {"accession": acc, "name": name, "organism": uni.get("organism", {}).get("scientificName", ""), "length": length,
            "total": total, "shown": len(eps), "epitopes": eps[:300], "coverage_tcell": cover_t[1:], "coverage_bcell": cover_b[1:],
            "url": f"https://www.iedb.org/antigen/UNIPROT:{acc}",
            "source": "Immune Epitope Database (IEDB) query API — database records"}
