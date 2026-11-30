"""Lookups in public databases: UniProt, RCSB PDB, ClinVar (NCBI) and PubChem.

Values are passed through as the databases report them; BioNexus only reshapes them for display.
"""
from __future__ import annotations

import os
import re
import time

import requests

TIMEOUT = 30
UA = {"User-Agent": "BioNexus/1.0 (https://bionexus.co.ke; hello@bionexus.co.ke)"}


class LookupError_(RuntimeError):
    """Raised with a message that is safe to show to the user."""


def _get(url: str, **kw) -> requests.Response:
    r = requests.get(url, timeout=TIMEOUT, headers={**UA, **kw.pop("headers", {})}, **kw)
    return r


# ---------------------------------------------------------------- UniProt
UNIPROT = "https://rest.uniprot.org/uniprotkb"
ACC_RE = re.compile(r"^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})(-\d+)?$", re.I)


def uniprot_search(query: str, organism: str = "", reviewed: bool = True, size: int = 15) -> list[dict]:
    q = query.strip()
    if not q:
        raise LookupError_("Type a protein name, gene or UniProt accession.")
    if ACC_RE.match(q):
        return [uniprot_brief(uniprot_entry(q.upper()))]
    parts = [f"({q})"]
    if organism.strip():
        o = organism.strip()
        parts.append(f"organism_id:{o}" if o.isdigit() else f'organism_name:"{o}"')
    if reviewed:
        parts.append("reviewed:true")
    r = _get(f"{UNIPROT}/search", params={
        "query": " AND ".join(parts), "size": size, "format": "json",
        "fields": "accession,id,protein_name,gene_names,organism_name,length,reviewed"})
    if r.status_code == 400:
        raise LookupError_("UniProt couldn't understand that search. Try a simpler term, e.g. 'insulin' or 'TP53'.")
    r.raise_for_status()
    return [uniprot_brief(e) for e in r.json().get("results", [])]


def _protein_name(e: dict) -> str:
    pd = e.get("proteinDescription", {})
    rec = pd.get("recommendedName") or (pd.get("submissionNames") or [{}])[0]
    return rec.get("fullName", {}).get("value", "")


def uniprot_brief(e: dict) -> dict:
    genes = e.get("genes") or []
    return {
        "accession": e.get("primaryAccession"), "id": e.get("uniProtkbId"),
        "name": _protein_name(e),
        "gene": (genes[0].get("geneName") or {}).get("value", "") if genes else "",
        "organism": e.get("organism", {}).get("scientificName", ""),
        "length": e.get("sequence", {}).get("length"),
        "reviewed": "Swiss-Prot" in e.get("entryType", ""),
    }


def uniprot_entry(acc: str) -> dict:
    r = _get(f"{UNIPROT}/{acc}.json")
    if r.status_code in (400, 404):
        raise LookupError_(f"{acc} was not found in UniProt.")
    r.raise_for_status()
    return r.json()


def _tidy(text: str) -> str:
    """Drop UniProt's inline evidence lists such as '(PubMed:123, PubMed:456)' for readability."""
    return re.sub(r"\s*\((?:(?:PubMed|ECO|By similarity|Ref\.)[^()]*?)(?:,\s*(?:PubMed|ECO)[^()]*?)*\)", "", text).strip()


def uniprot_detail(acc: str) -> dict:
    e = uniprot_entry(acc.strip().upper())
    out = uniprot_brief(e)
    comments: dict[str, list[str]] = {}
    diseases = []
    for c in e.get("comments", []):
        t = c.get("commentType")
        if t == "DISEASE" and c.get("disease"):
            d = c["disease"]
            diseases.append({"name": d.get("diseaseId", ""), "acronym": d.get("acronym", ""),
                             "description": _tidy(d.get("description", "")),
                             "mim": (d.get("diseaseCrossReference") or {}).get("id", "")})
        elif t == "SUBCELLULAR LOCATION":
            locs = [l.get("location", {}).get("value") for l in c.get("subcellularLocations", [])]
            comments.setdefault("Subcellular location", []).append(", ".join(x for x in locs if x))
        else:
            texts = [_tidy(x.get("value", "")) for x in c.get("texts", [])]
            if texts:
                comments.setdefault(t.capitalize().replace("_", " "), []).extend(texts)
    features = []
    for f in e.get("features", []):
        loc = f.get("location", {})
        features.append({"type": f.get("type"), "description": f.get("description", ""),
                         "start": (loc.get("start") or {}).get("value"), "end": (loc.get("end") or {}).get("value")})
    go: dict[str, list[dict]] = {"Molecular function": [], "Biological process": [], "Cellular component": []}
    aspect = {"F": "Molecular function", "P": "Biological process", "C": "Cellular component"}
    pdb, kegg, reactome = [], [], []
    for x in e.get("uniProtKBCrossReferences", []):
        props = {p["key"]: p["value"] for p in x.get("properties", [])}
        db = x.get("database")
        if db == "GO":
            term = props.get("GoTerm", "")
            if ":" in term:
                go[aspect.get(term[0], "Biological process")].append({"id": x["id"], "term": term[2:]})
        elif db == "PDB":
            pdb.append({"id": x["id"], "method": props.get("Method", ""), "resolution": props.get("Resolution", ""),
                        "chains": props.get("Chains", "")})
        elif db == "KEGG":
            kegg.append(x["id"])
        elif db == "Reactome":
            reactome.append({"id": x["id"], "name": props.get("PathwayName", "")})
    seq = e.get("sequence", {})
    out.update({
        "mass_da": seq.get("molWeight"), "sequence": seq.get("value", ""),
        "annotation_score": e.get("annotationScore"),
        "comments": comments, "diseases": diseases, "features": features[:200],
        "go": go, "pdb": pdb[:100], "kegg": kegg, "reactome": reactome[:50],
        "url": f"https://www.uniprot.org/uniprotkb/{out['accession']}/entry",
        "source": "UniProtKB", "label": "database",
    })
    return out


# ---------------------------------------------------------------- RCSB PDB
PDB_ID_RE = re.compile(r"^[0-9][A-Za-z0-9]{3}$")
GQL = "https://data.rcsb.org/graphql"


def _gql(query: str, variables: dict) -> dict:
    r = requests.post(GQL, json={"query": query, "variables": variables}, timeout=TIMEOUT, headers=UA)
    r.raise_for_status()
    d = r.json()
    if d.get("errors"):
        raise LookupError_("The PDB couldn't process that request.")
    return d["data"]


def pdb_search(text: str, rows: int = 15) -> list[dict]:
    t = text.strip()
    if not t:
        raise LookupError_("Type a PDB ID (e.g. 4INS) or a keyword.")
    if PDB_ID_RE.match(t):
        ids = [t.upper()]
    else:
        body = {"query": {"type": "terminal", "service": "full_text", "parameters": {"value": t}},
                "return_type": "entry", "request_options": {"paginate": {"start": 0, "rows": rows},
                                                             "results_content_type": ["experimental"]}}
        r = requests.post("https://search.rcsb.org/rcsbsearch/v2/query", json=body, timeout=TIMEOUT, headers=UA)
        if r.status_code == 204:
            return []
        r.raise_for_status()
        ids = [x["identifier"] for x in r.json().get("result_set", [])]
    if not ids:
        return []
    data = _gql("""query($ids:[String!]!){entries(entry_ids:$ids){rcsb_id struct{title}
        exptl{method} rcsb_entry_info{resolution_combined} rcsb_accession_info{initial_release_date}}}""", {"ids": ids})
    out = []
    for e in data.get("entries") or []:
        if not e:
            continue
        res = (e.get("rcsb_entry_info") or {}).get("resolution_combined") or []
        out.append({"id": e["rcsb_id"], "title": (e.get("struct") or {}).get("title", ""),
                    "method": ", ".join(x["method"] for x in e.get("exptl") or []),
                    "resolution": res[0] if res else None,
                    "released": ((e.get("rcsb_accession_info") or {}).get("initial_release_date") or "")[:10]})
    return out


def pdb_detail(pdb_id: str) -> dict:
    pid = pdb_id.strip().upper()
    if not PDB_ID_RE.match(pid):
        raise LookupError_("A PDB ID has 4 characters, starting with a digit (e.g. 4INS).")
    data = _gql("""query($id:String!){entry(entry_id:$id){rcsb_id struct{title pdbx_descriptor}
        exptl{method} rcsb_entry_info{resolution_combined molecular_weight deposited_atom_count polymer_entity_count}
        rcsb_accession_info{initial_release_date deposit_date}
        rcsb_primary_citation{title journal_abbrev year pdbx_database_id_PubMed pdbx_database_id_DOI rcsb_authors}
        polymer_entities{rcsb_polymer_entity{pdbx_description} entity_poly{rcsb_entity_polymer_type pdbx_strand_id rcsb_sample_sequence_length}
          rcsb_entity_source_organism{scientific_name}
          rcsb_polymer_entity_container_identifiers{reference_sequence_identifiers{database_accession database_name}}}
        nonpolymer_entities{nonpolymer_comp{chem_comp{id name formula}}}}}""", {"id": pid})
    e = data.get("entry")
    if not e:
        raise LookupError_(f"{pid} was not found in the PDB.")
    info = e.get("rcsb_entry_info") or {}
    cit = e.get("rcsb_primary_citation") or {}
    entities = []
    for p in e.get("polymer_entities") or []:
        refs = ((p.get("rcsb_polymer_entity_container_identifiers") or {}).get("reference_sequence_identifiers") or [])
        entities.append({
            "description": (p.get("rcsb_polymer_entity") or {}).get("pdbx_description", ""),
            "type": (p.get("entity_poly") or {}).get("rcsb_entity_polymer_type", ""),
            "chains": (p.get("entity_poly") or {}).get("pdbx_strand_id", ""),
            "length": (p.get("entity_poly") or {}).get("rcsb_sample_sequence_length"),
            "organism": ", ".join(o["scientific_name"] for o in p.get("rcsb_entity_source_organism") or [] if o.get("scientific_name")),
            "uniprot": [r["database_accession"] for r in refs if r.get("database_name") == "UniProt"],
        })
    ligands = []
    for n in e.get("nonpolymer_entities") or []:
        c = ((n.get("nonpolymer_comp") or {}).get("chem_comp") or {})
        if c.get("id") and c["id"] not in ("HOH",):
            ligands.append({"id": c["id"], "name": c.get("name", ""), "formula": c.get("formula", "")})
    res = info.get("resolution_combined") or []
    return {
        "id": pid, "title": (e.get("struct") or {}).get("title", ""),
        "method": ", ".join(x["method"] for x in e.get("exptl") or []),
        "resolution": res[0] if res else None,
        "molecular_weight_kda": info.get("molecular_weight"), "atoms": info.get("deposited_atom_count"),
        "released": ((e.get("rcsb_accession_info") or {}).get("initial_release_date") or "")[:10],
        "citation": {"title": cit.get("title"), "journal": cit.get("journal_abbrev"), "year": cit.get("year"),
                     "pmid": cit.get("pdbx_database_id_PubMed"), "doi": cit.get("pdbx_database_id_DOI"),
                     "authors": (cit.get("rcsb_authors") or [])[:6]},
        "entities": entities, "ligands": ligands,
        "structure_url": f"https://files.rcsb.org/download/{pid}.cif",
        "pdb_format_url": f"https://files.rcsb.org/download/{pid}.pdb",
        "url": f"https://www.rcsb.org/structure/{pid}",
        "source": "RCSB Protein Data Bank", "label": "database",
    }


# ---------------------------------------------------------------- ClinVar (NCBI E-utilities)
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
_last_ncbi = 0.0


def _eutils(path: str, **params) -> dict:
    global _last_ncbi
    wait = 0.35 - (time.time() - _last_ncbi)  # stay under NCBI's 3 requests/second
    if wait > 0:
        time.sleep(wait)
    _last_ncbi = time.time()
    params.update({"retmode": "json", "tool": "BioNexus", "email": os.getenv("NCBI_EMAIL") or "hello@bionexus.co.ke"})
    if os.getenv("NCBI_API_KEY"):
        params["api_key"] = os.environ["NCBI_API_KEY"]
    for attempt in range(4):  # NCBI answers 429 when its per-IP rate limit is hit; back off and retry
        r = requests.get(f"{EUTILS}/{path}", params=params, timeout=30, headers=UA)
        if r.status_code != 429:
            break
        time.sleep(1.5 * (attempt + 1))
    r.raise_for_status()
    return r.json()


CLINSIG = {"pathogenic": "pathogenic[clnsig]", "likely_pathogenic": "likely pathogenic[clnsig]",
           "uncertain": "uncertain significance[clnsig]", "benign": "benign[clnsig]",
           "likely_benign": "likely benign[clnsig]", "conflicting": "conflicting interpretations of pathogenicity[clnsig]"}


def clinvar_search(query: str, significance: str = "", limit: int = 40) -> dict:
    q = query.strip()
    if not q:
        raise LookupError_("Type a gene (e.g. BRCA1), a variant (e.g. NM_007294.4:c.181T>G), rsID or condition.")
    term = f"{q}[gene]" if re.fullmatch(r"[A-Za-z0-9-]{2,15}", q) and not q.lower().startswith("rs") and not q.isdigit() else q
    if significance in CLINSIG:
        term = f"({term}) AND {CLINSIG[significance]}"
    s = _eutils("esearch.fcgi", db="clinvar", term=term, retmax=limit, sort="relevance")["esearchresult"]
    ids = s.get("idlist", [])
    if not ids and term.endswith("[gene]"):  # fall back to free text
        term = q if significance not in CLINSIG else f"({q}) AND {CLINSIG[significance]}"
        s = _eutils("esearch.fcgi", db="clinvar", term=term, retmax=limit)["esearchresult"]
        ids = s.get("idlist", [])
    if not ids:
        return {"count": 0, "variants": [], "query": term}
    summ = _eutils("esummary.fcgi", db="clinvar", id=",".join(ids))["result"]
    out = []
    for uid in summ.get("uids", []):
        r = summ[uid]
        g = r.get("germline_classification") or {}
        loc = ((r.get("variation_set") or [{}])[0].get("variation_loc") or [])
        loc38 = next((l for l in loc if l.get("assembly_name") == "GRCh38"), loc[0] if loc else {})
        out.append({
            "uid": uid, "accession": r.get("accession"), "title": r.get("title"),
            "classification": g.get("description") or "not provided", "review_status": g.get("review_status", ""),
            "last_evaluated": (g.get("last_evaluated") or "")[:10],
            "conditions": [t.get("trait_name") for t in g.get("trait_set", []) if t.get("trait_name")][:6],
            "genes": [x.get("symbol") for x in r.get("genes", [])],
            "consequence": r.get("molecular_consequence_list", []),
            "protein_change": r.get("protein_change", ""),
            "location": f"chr{loc38.get('chr')}:{loc38.get('start')}" if loc38.get("chr") else "",
            "type": (r.get("variation_set") or [{}])[0].get("variant_type", ""),
            "url": f"https://www.ncbi.nlm.nih.gov/clinvar/variation/{uid}/",
        })
    return {"count": int(s.get("count", len(out))), "variants": out, "query": term,
            "source": "NCBI ClinVar", "label": "database"}


# ---------------------------------------------------------------- PubChem
PUG = "https://pubchem.ncbi.nlm.nih.gov/rest/pug"
PROPS = ("MolecularFormula,MolecularWeight,IUPACName,SMILES,InChIKey,XLogP,TPSA,HBondDonorCount,"
         "HBondAcceptorCount,RotatableBondCount,ExactMass,Charge,Complexity,HeavyAtomCount")


def pubchem_compound(query: str, kind: str = "name") -> dict:
    q = query.strip()
    if not q:
        raise LookupError_("Type a compound name, PubChem CID or SMILES.")
    if kind == "auto":
        kind = "cid" if q.isdigit() else ("smiles" if re.search(r"[=#()\[\]@]", q) or (q.isupper() and len(q) > 6 and " " not in q) else "name")
    if kind == "smiles":
        r = requests.post(f"{PUG}/compound/smiles/property/{PROPS}/JSON", data={"smiles": q}, timeout=TIMEOUT, headers=UA)
    else:
        r = _get(f"{PUG}/compound/{kind}/{requests.utils.quote(q, safe='')}/property/{PROPS}/JSON")
    if r.status_code in (400, 404):
        raise LookupError_(f"PubChem has no compound matching '{q}'.")
    r.raise_for_status()
    props = r.json()["PropertyTable"]["Properties"]
    p = props[0]
    cid = p["CID"]
    syn = _get(f"{PUG}/compound/cid/{cid}/synonyms/JSON")
    synonyms = syn.json()["InformationList"]["Information"][0].get("Synonym", [])[:12] if syn.ok else []
    desc = _get(f"{PUG}/compound/cid/{cid}/description/JSON")
    description, desc_src = "", ""
    if desc.ok:
        items = [i for i in desc.json().get("InformationList", {}).get("Information", []) if i.get("Description")]
        rank = ["DrugBank", "ChEBI", "NCI Thesaurus (NCIt)", "LiverTox", "MeSH"]
        items.sort(key=lambda i: next((k for k, n in enumerate(rank) if n in i.get("DescriptionSourceName", "")), len(rank)))
        if items:
            description, desc_src = items[0]["Description"], items[0].get("DescriptionSourceName", "")
    mw = float(p.get("MolecularWeight") or 0)
    lip = {  # Lipinski rule of five, from PubChem's computed properties
        "MW ≤ 500": mw <= 500, "XLogP ≤ 5": (p.get("XLogP") is None) or p["XLogP"] <= 5,
        "H-bond donors ≤ 5": p.get("HBondDonorCount", 0) <= 5, "H-bond acceptors ≤ 10": p.get("HBondAcceptorCount", 0) <= 10,
    }
    has3d = _get(f"{PUG}/compound/cid/{cid}/SDF", params={"record_type": "3d"}).ok
    return {
        "cid": cid, "title": synonyms[0] if synonyms else p.get("IUPACName", ""), "properties": p,
        "synonyms": synonyms, "description": description, "description_source": desc_src,
        "lipinski": lip, "lipinski_violations": sum(1 for v in lip.values() if not v),
        "matches": len(props),
        "sdf3d_url": f"{PUG}/compound/cid/{cid}/SDF?record_type=3d" if has3d else None,
        "image_url": f"{PUG}/compound/cid/{cid}/PNG?image_size=300x300",
        "url": f"https://pubchem.ncbi.nlm.nih.gov/compound/{cid}",
        "source": "PubChem (NCBI)", "label": "database",
    }
