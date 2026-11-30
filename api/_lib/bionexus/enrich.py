"""Pathway and Gene Ontology over-representation analysis.

* Reactome Analysis Service (reactome.org) — pathway over-representation (hypergeometric test, BH FDR).
* g:Profiler g:GOSt (biit.cs.ut.ee/gprofiler) — Gene Ontology BP/MF/CC with g:SCS multiple-testing correction.
KEGG data is not used (its API is licensed for academic use only); genes link out to the KEGG website instead.
"""
from __future__ import annotations

import requests

UA = {"User-Agent": "BioNexus/1.0 (https://bionexus.co.ke; hello@bionexus.co.ke)"}
ORGANISMS = {  # id: (label, g:Profiler organism, Reactome species taxon, KEGG organism code)
    "hsapiens": ("Human (Homo sapiens)", "hsapiens", "9606", "hsa"),
    "mmusculus": ("Mouse (Mus musculus)", "mmusculus", "10090", "mmu"),
    "rnorvegicus": ("Rat (Rattus norvegicus)", "rnorvegicus", "10116", "rno"),
    "drerio": ("Zebrafish (Danio rerio)", "drerio", "7955", "dre"),
    "dmelanogaster": ("Fruit fly (Drosophila melanogaster)", "dmelanogaster", "7227", "dme"),
    "scerevisiae": ("Yeast (Saccharomyces cerevisiae)", "scerevisiae", "4932", "sce"),
    "athaliana": ("Arabidopsis thaliana", "athaliana", "3702", "ath"),
}


class EnrichError(RuntimeError):
    pass


def reactome(genes: list[str], taxon: str, top: int = 25) -> dict:
    url = ("https://reactome.org/AnalysisService/identifiers/projection"
           f"?pageSize={top}&page=1&sortBy=ENTITIES_FDR&order=ASC&resource=TOTAL&interactors=false&species={taxon}")
    r = requests.post(url, data="\n".join(genes), headers={**UA, "Content-Type": "text/plain"}, timeout=60)
    if r.status_code == 404:
        return {"pathways": [], "not_found": len(genes), "token": None}
    r.raise_for_status()
    d = r.json()
    out = []
    for p in d.get("pathways", []):
        e = p.get("entities", {})
        out.append({"id": p["stId"], "name": p["name"], "found": e.get("found"), "total": e.get("total"),
                    "ratio": e.get("ratio"), "p": e.get("pValue"), "fdr": e.get("fdr"),
                    "url": f"https://reactome.org/content/detail/{p['stId']}"})
    token = (d.get("summary") or {}).get("token")
    return {"pathways": out, "not_found": d.get("identifiersNotFound", 0), "token": token,
            "browser_url": f"https://reactome.org/PathwayBrowser/#/DTAB=AN&ANALYSIS={token}" if token else None,
            "version": f"Reactome Analysis Service (database release {d.get('summary', {}).get('dbVersion', '') or 'current'})"}


def gene_ontology(genes: list[str], organism: str, background: list[str] | None = None, top: int = 30) -> dict:
    body = {"organism": organism, "query": genes, "sources": ["GO:BP", "GO:MF", "GO:CC"],
            "user_threshold": 0.05, "significance_threshold_method": "g_SCS", "no_evidences": True,
            "no_iea": False, "ordered": False}
    if background:
        body["background"] = background
        body["domain_scope"] = "custom"
    r = requests.post("https://biit.cs.ut.ee/gprofiler/api/gost/profile/", json=body, headers=UA, timeout=60)
    r.raise_for_status()
    d = r.json()
    terms = sorted(d.get("result", []), key=lambda x: x["p_value"])[:top]
    return {"terms": [{"source": t["source"], "id": t["native"], "name": t["name"], "p": t["p_value"],
                       "found": t["intersection_size"], "term_size": t["term_size"], "query_size": t["query_size"],
                       "url": f"https://amigo.geneontology.org/amigo/term/{t['native']}"} for t in terms],
            "version": f"g:Profiler {d.get('meta', {}).get('version', '')} (g:SCS correction)"}


def run(genes: list[str], organism: str = "hsapiens", background: list[str] | None = None) -> dict:
    genes = list(dict.fromkeys(g.strip() for g in genes if g and g.strip()))[:3000]
    if len(genes) < 3:
        raise EnrichError("Need at least 3 genes for enrichment analysis.")
    if organism not in ORGANISMS:
        raise EnrichError("Unsupported organism.")
    label, gp, taxon, kegg = ORGANISMS[organism]
    errors = []
    try:
        rx = reactome(genes, taxon)
    except Exception as e:  # noqa: BLE001
        rx, _ = {"pathways": [], "error": True}, errors.append(f"Reactome: {str(e)[:120]}")
    try:
        go = gene_ontology(genes, gp, background[:20000] if background else None)
    except Exception as e:  # noqa: BLE001
        go, _ = {"terms": [], "error": True}, errors.append(f"g:Profiler: {str(e)[:120]}")
    if errors and not rx.get("pathways") and not go.get("terms"):
        raise EnrichError("The enrichment services didn't respond. Please try again shortly.")
    return {
        "organism": label, "genes_submitted": len(genes), "reactome": rx, "go": go,
        "kegg_links": [{"gene": g, "url": f"https://www.kegg.jp/kegg-bin/search_pathway_text?map={kegg}&keyword={g}&mode=1&viewImage=true"}
                       for g in genes[:200]],
        "errors": errors, "label": "database",
        "note": "Over-representation statistics are computed by Reactome and g:Profiler; KEGG links open the KEGG website.",
    }
