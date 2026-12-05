"""BioNexus API (FastAPI) — served at /api/py/* on bionexus.co.ke.

Every number comes from validated scientific software (Biopython, NCBI). The AI endpoints
only explain results that this server has just recomputed itself, so a client can never
feed the AI altered numbers.
"""
from __future__ import annotations

import hashlib
import io
import os
import re

import requests
import sys
from dataclasses import asdict
from typing import Literal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "_lib"))

# Read-only home on serverless hosts: give libraries a writable HOME before they import.
if not os.access(os.path.expanduser("~"), os.W_OK):
    os.environ["HOME"] = "/tmp"

import Bio  # noqa: E402
from fastapi import Query, FastAPI, File, Form, Request, UploadFile  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from bionexus import __version__, ai, amr, blast, dbs, dbs2, dna, enrich, expression, geo, phylo, limits, ncbi, protein, report, vcf, viz, microbiome, singlecell  # noqa: E402

ncbi.configure()

app = FastAPI(title="BioNexus API", version=__version__, docs_url="/api/py/docs",
              openapi_url="/api/py/openapi.json")

MAX_TEXT = 600_000


class ApiError(Exception):
    def __init__(self, status: int, message: str, details: str = ""):
        self.status, self.message, self.details = status, message, details


@app.exception_handler(Exception)
async def _unexpected(_req: Request, exc: Exception):
    # Unexpected failures still answer in JSON, with a short technical note for troubleshooting.
    return JSONResponse(status_code=500, content={
        "error": "Something went wrong on the BioNexus server. Please try again; if it keeps happening, tell us via Feedback.",
        "details": f"{type(exc).__name__}: {str(exc)[:400]}"})


@app.exception_handler(ApiError)
async def _api_error(_: Request, e: ApiError):
    return JSONResponse({"error": e.message, "details": e.details}, status_code=e.status)


def _visitor(req: Request) -> str:
    fwd = req.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() or (req.client.host if req.client else None)
    return limits.visitor_key(ip)


def _consume(kind: str, req: Request) -> int:
    try:
        return limits.consume(kind, _visitor(req))
    except limits.LimitReached as e:
        raise ApiError(429, str(e)) from e


def _pick(records: list[tuple[str, str]], record_id: str | None) -> tuple[str, str]:
    if record_id:
        for rid, seq in records:
            if rid == record_id:
                return rid, seq
    return records[0]


# ---------------------------------------------------------------- health
@app.get("/api/py/health")
def health(req: Request):
    return {
        "ok": True,
        "version": __version__,
        "biopython": Bio.__version__,
        "ai_available": ai.available(),
        "ai_remaining": limits.remaining("ai", _visitor(req)),
    }


# ---------------------------------------------------------------- DNA
class DnaIn(BaseModel):
    text: str = Field(max_length=MAX_TEXT)
    min_orf: int = Field(30, ge=10, le=1000)
    table: Literal[1, 2, 3, 4, 5, 11] = 1
    window: int = Field(100, ge=10, le=5000)
    record_id: str | None = None


def _dna(body: DnaIn):
    try:
        records = dna.parse_input(body.text)
    except dna.SequenceError as e:
        raise ApiError(400, str(e)) from e
    rid, seq = _pick(records, body.record_id)
    return records, dna.analyse(rid, seq, body.min_orf, body.table)


@app.post("/api/py/dna")
def dna_analyse(body: DnaIn):
    records, r = _dna(body)
    xs, ys = dna.gc_window(r.sequence, body.window)
    out = asdict(r)
    out.pop("sequence")
    out["orfs"] = out["orfs"][:200]
    out["orf_count"] = len(r.orfs)
    out["gc_window"] = {"x": xs, "y": ys, "window": body.window}
    out["records"] = [rid for rid, _ in records][:500]
    out["label"] = "computed"
    return out


class AccessionIn(BaseModel):
    accession: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.]+$")


@app.post("/api/py/dna/fetch")
def dna_fetch(body: AccessionIn, req: Request):
    _consume("ncbi", req)
    try:
        rid, desc, seq = ncbi.fetch_sequence(body.accession)
    except Exception as e:
        raise ApiError(404, f"Could not fetch {body.accession} from NCBI Nucleotide.", str(e)[:300]) from e
    if len(seq) > dna.MAX_LENGTH:
        raise ApiError(400, f"{rid} is {len(seq):,} nt — longer than the {dna.MAX_LENGTH:,} nt limit.")
    return {"id": rid, "description": desc, "fasta": f">{desc}\n{seq}", "length": len(seq), "label": "database"}


@app.post("/api/py/protein/fetch")
def protein_fetch(body: AccessionIn, req: Request):
    _consume("ncbi", req)
    try:
        rid, desc, seq = ncbi.fetch_sequence(body.accession, db="protein")
    except Exception as e:
        raise ApiError(404, f"Could not fetch {body.accession} from NCBI Protein. Check it is a protein accession "
                            "(e.g. NP_000198.1 or P01308).", str(e)[:300]) from e
    if len(seq) > protein.MAX_LENGTH:
        raise ApiError(400, f"{rid} is {len(seq):,} aa — longer than the {protein.MAX_LENGTH:,} aa limit.")
    return {"id": rid, "description": desc, "fasta": f">{desc}\n{seq}", "length": len(seq), "label": "database"}


# ---------------------------------------------------------------- protein
class ProteinIn(BaseModel):
    text: str = Field(max_length=MAX_TEXT)
    window: int = Field(9, ge=3, le=31)
    record_id: str | None = None


def _protein(body: ProteinIn):
    try:
        records = protein.parse_input(body.text)
        rid, seq = _pick(records, body.record_id)
        return records, protein.analyse(rid, seq)
    except protein.ProteinError as e:
        raise ApiError(400, str(e)) from e


@app.post("/api/py/protein")
def protein_analyse(body: ProteinIn):
    records, r = _protein(body)
    out = asdict(r)
    out.pop("sequence")
    out["hydropathy"] = None
    if r.length >= body.window:
        xs, ys = protein.hydropathy(r.sequence, body.window)
        out["hydropathy"] = {"x": xs, "y": ys, "window": body.window}
    out["records"] = [rid for rid, _ in records][:500]
    out["label"] = "computed"
    return out


# ---------------------------------------------------------------- visualisation
class VizIn(BaseModel):
    text: str = Field(max_length=MAX_TEXT)
    kind: Literal["dna", "protein"] = "dna"
    window: int | None = Field(None, ge=3, le=5000)
    record_id: str | None = None


@app.post("/api/py/visualise")
def visualise(body: VizIn):
    try:
        return viz.build(body.text, body.kind, body.window, body.record_id)
    except (dna.SequenceError, protein.ProteinError) as e:
        raise ApiError(400, str(e)) from e


# ---------------------------------------------------------------- database lookups
def _lookup(fn, req: Request, kind: str = "ncbi"):
    _consume(kind, req)
    try:
        return fn()
    except dbs.LookupError_ as e:
        raise ApiError(404, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "The database didn't respond. Please try again in a moment.", str(e)[:300]) from e


@app.get("/api/py/uniprot/search")
def uniprot_search(req: Request, q: str = Query(..., max_length=200), organism: str = Query("", max_length=80),
                   reviewed: bool = True):
    return {"results": _lookup(lambda: dbs.uniprot_search(q, organism, reviewed), req, "lookup"),
            "source": "UniProtKB", "label": "database"}


@app.get("/api/py/uniprot/{acc}")
def uniprot_entry(acc: str, req: Request):
    if not dbs.ACC_RE.match(acc):
        raise ApiError(400, "That isn't a UniProt accession (e.g. P01308).")
    return _lookup(lambda: dbs.uniprot_detail(acc), req, "lookup")


@app.get("/api/py/pdb/search")
def pdb_search(req: Request, q: str = Query(..., max_length=200)):
    return {"results": _lookup(lambda: dbs.pdb_search(q), req, "lookup"), "source": "RCSB PDB", "label": "database"}


@app.get("/api/py/pdb/{pdb_id}")
def pdb_entry(pdb_id: str, req: Request):
    return _lookup(lambda: dbs.pdb_detail(pdb_id), req, "lookup")


@app.get("/api/py/clinvar")
def clinvar(req: Request, q: str = Query(..., max_length=200),
            significance: Literal["", "pathogenic", "likely_pathogenic", "uncertain", "benign", "likely_benign", "conflicting"] = ""):
    return _lookup(lambda: dbs.clinvar_search(q, significance), req)


@app.get("/api/py/pubchem")
def pubchem(req: Request, q: str = Query(..., max_length=500), kind: Literal["auto", "name", "cid", "smiles"] = "auto"):
    return _lookup(lambda: dbs.pubchem_compound(q, kind), req)


# ---------------------------------------------------------------- Stage 2 databases
@app.get("/api/py/ensembl/gene")
def ensembl_gene(req: Request, q: str = Query(..., max_length=80), species: str = Query("homo_sapiens", max_length=60)):
    return _lookup(lambda: dbs2.ensembl_gene(q, species), req, "lookup")


@app.get("/api/py/ensembl/vep")
def ensembl_vep(req: Request, q: str = Query(..., max_length=200)):
    return _lookup(lambda: dbs2.ensembl_vep(q), req, "lookup")


@app.get("/api/py/alphafold")
def alphafold(req: Request, q: str = Query(..., max_length=80), organism: str = Query("", max_length=60)):
    return _lookup(lambda: dbs2.alphafold(q, organism), req, "lookup")


@app.get("/api/py/interpro")
def interpro(req: Request, q: str = Query(..., max_length=80), organism: str = Query("", max_length=60)):
    return _lookup(lambda: dbs2.interpro(q, organism), req, "lookup")


class IprIn(BaseModel):
    sequence: str = Field(..., max_length=20000)


@app.post("/api/py/interproscan")
def interproscan_submit(body: IprIn, req: Request):
    return {"job": _lookup(lambda: dbs2.interproscan_submit(body.sequence, blast._email()), req, "blast")}


@app.get("/api/py/interproscan/{job}")
def interproscan_check(job: str):
    try:
        st = dbs2.interproscan_status(job)
        if st == "FINISHED":
            return {"status": "done", **dbs2.interproscan_result(job)}
        if st in ("RUNNING", "QUEUED", "PENDING"):
            return {"status": "running"}
        raise ApiError(502, f"InterProScan stopped with status {st}. Please submit again.")
    except dbs.LookupError_ as e:
        raise ApiError(404, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "EMBL-EBI didn't respond. Your job is still there; try again in a moment.", str(e)[:300]) from e


@app.get("/api/py/reactome/search")
def reactome_search(req: Request, q: str = Query(..., max_length=120), species: str = Query("Homo sapiens", max_length=60)):
    return _lookup(lambda: dbs2.reactome_search(q, species), req, "lookup")


@app.get("/api/py/reactome/{st_id}")
def reactome_pathway(st_id: str, req: Request):
    return _lookup(lambda: dbs2.reactome_pathway(st_id), req, "lookup")


@app.get("/api/py/iedb")
def iedb(req: Request, q: str = Query(..., max_length=80), kind: Literal["all", "tcell", "bcell"] = "all",
         organism: str = Query("", max_length=60)):
    return _lookup(lambda: dbs2.iedb_epitopes(q, kind, organism), req, "lookup")


# ---------------------------------------------------------------- AMR gene screening
class AmrIn(BaseModel):
    text: str = Field(..., max_length=400_000)


ACCESSION_RE = re.compile(r"^[A-Z]{1,2}_?\d{5,9}(\.\d+)?$")


@app.post("/api/py/amr")
def amr_screen(body: AmrIn, req: Request):
    _consume("expression", req)
    text = body.text.strip()
    source = ""
    if ACCESSION_RE.match(text):
        try:
            rid, desc, seq = ncbi.fetch_sequence(text, "protein" if text.startswith(("WP_", "NP_", "XP_", "YP_")) else "nucleotide")
        except Exception as e:  # noqa: BLE001
            raise ApiError(404, f"Couldn't fetch {text} from NCBI. Check the accession.", str(e)[:200]) from e
        if len(seq) > amr.MAX_DNA:
            raise ApiError(400, f"{text} is {len(seq):,} long; the screen accepts up to {amr.MAX_DNA:,} bases. Paste a contig or region instead.")
        text, source = f">{rid} {desc}\n{seq}", f"{rid} {desc}"
    try:
        res = amr.screen(text)
    except amr.AmrError as e:
        raise ApiError(400, str(e)) from e
    return {**res, "fetched": source}


# ---------------------------------------------------------------- VCF statistics + VEP annotation
@app.post("/api/py/vcf")
async def vcf_analyse(req: Request, file: UploadFile | None = File(None), text: str = Form(""), annotate: bool = Form(True)):
    _consume("expression", req)
    raw = await file.read(vcf.MAX_BYTES + 1) if file is not None else text.encode()
    try:
        text = vcf.read_bytes(raw)
        samples, recs = vcf.parse(text)
        out = {"stats": vcf.stats(samples, recs), "annotation": [], "annotation_error": "", "annotated": 0}
        if annotate:
            try:
                out["annotation"] = vcf.annotate(recs)
                out["annotated"] = min(len(recs), vcf.MAX_ANNOTATE)
            except vcf.VcfError as e:
                out["annotation_error"] = str(e)
        return out
    except vcf.VcfError as e:
        raise ApiError(400, str(e)) from e


@app.get("/api/py/vcf/example")
def vcf_example():
    return Response(open(vcf.EXAMPLE).read(), media_type="text/plain")


@app.get("/api/py/vcf/gatk-script")
def vcf_gatk_script(sample: str = Query("sample1", max_length=40)):
    return Response(vcf.gatk_script(sample), media_type="text/x-shellscript",
                    headers={"Content-Disposition": 'attachment; filename="gatk_germline_bestpractices.sh"'})


# ---------------------------------------------------------------- Microbiome (QIIME 2-style core metrics)
@app.post("/api/py/microbiome")
async def microbiome_analyse(req: Request, table: UploadFile | None = File(None), metadata: UploadFile | None = File(None),
                             table_text: str = Form(""), metadata_text: str = Form(""), group: str = Form(""),
                             depth: int = Form(0), rank: str = Form("genus")):
    _consume("expression", req)
    t = (await table.read(15_000_001)).decode("utf-8", "replace") if table is not None else table_text
    m = (await metadata.read(2_000_001)).decode("utf-8", "replace") if metadata is not None else metadata_text
    if len(t) > 15_000_000:
        raise ApiError(400, "The feature table is larger than 15 MB. Filter rare features first.")
    try:
        return microbiome.analyse(t, m, group.strip(), depth or None, rank if rank in microbiome.RANKS else "genus")
    except microbiome.MicrobiomeError as e:
        raise ApiError(400, str(e)) from e


@app.get("/api/py/microbiome/example")
def microbiome_example():
    t, m = microbiome.example()
    return {"table": t, "metadata": m, "group": "dx",
            "citation": "Baxter NT et al. (2016) Microbiota-based model improves the sensitivity of fecal immunochemical test for detecting colonic lesions. Genome Med 8:37. Data: riffomonas/minimalR-raw_data."}


@app.get("/api/py/microbiome/qiime2-script")
def microbiome_qiime2_script(group: str = Query("body-site", max_length=60), depth: int = Query(1000, ge=10, le=1_000_000)):
    return Response(microbiome.qiime2_script(group, depth), media_type="text/x-shellscript",
                    headers={"Content-Disposition": 'attachment; filename="qiime2_amplicon_workflow.sh"'})


# ---------------------------------------------------------------- Single-cell RNA-seq
@app.post("/api/py/singlecell")
async def singlecell_run(req: Request, file: UploadFile | None = File(None), example: str = Form(""), min_genes: int = Form(200),
                         max_mt: float = Form(20.0), max_genes: int = Form(0), n_hvg: int = Form(2000), n_pcs: int = Form(30),
                         resolution: float = Form(0.8), predict_types: bool = Form(True)):
    _consume("expression", req)
    try:
        if example == "pbmc3k":
            counts = singlecell.load_example()
        elif file is not None:
            raw = await file.read(5_000_001)
            counts = singlecell.read_upload(file.filename or "upload", raw)
        else:
            raise ApiError(400, "Upload a file or choose the example.")
        return singlecell.run(counts, min_genes=max(0, min_genes), max_mt=min(100.0, max(1.0, max_mt)), max_genes=max_genes or None,
                              n_hvg=min(5000, max(200, n_hvg)), n_pcs=min(50, max(5, n_pcs)), resolution=min(3.0, max(0.05, resolution)),
                              predict=predict_types)
    except singlecell.ScError as e:
        raise ApiError(400, str(e)) from e


# ---------------------------------------------------------------- BLAST (runs on NCBI's servers)
class BlastIn(BaseModel):
    text: str = Field(max_length=MAX_TEXT)
    program: Literal["blastn", "blastp", "blastx", "tblastn"] = "blastn"
    database: str = Field("ebi:em_cds_std_hum", max_length=60)
    expect: float = Field(0.05, gt=0, le=1000)
    megablast: bool = True


RID_RE = r"^([A-Z0-9]{6,20}|ncbiblast-[A-Za-z0-9-]{10,80})$"
_blast_cache: dict[str, dict] = {}


@app.get("/api/py/blast/options")
def blast_options():
    return {p: {"query": q, "databases": dbs, "default": blast.DEFAULT_DB[p]} for p, (q, dbs) in blast.PROGRAMS.items()}


@app.post("/api/py/blast")
def blast_submit(body: BlastIn, req: Request):
    try:
        blast.clean_query(body.text, blast.PROGRAMS[body.program][0])  # validate before using quota
        if body.database not in blast.PROGRAMS[body.program][1]:
            raise blast.BlastError(f"{body.database} is not available for {body.program}.")
    except blast.BlastError as e:
        raise ApiError(400, str(e)) from e
    _consume("blast_ncbi" if body.database.startswith("ncbi:") else "blast", req)
    try:
        return blast.submit(body.program, body.database, body.text, body.expect, body.megablast)
    except blast.BlastError as e:
        raise ApiError(502, str(e)) from e
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "Could not reach the BLAST service. Please try again in a minute.", str(e)[:300]) from e


def _blast_result(rid: str) -> dict:
    if rid in _blast_cache:
        return _blast_cache[rid]
    res = blast.fetch_ebi(rid) if blast.is_ebi(rid) else blast.fetch(rid)
    _blast_cache[rid] = res
    if len(_blast_cache) > 200:
        _blast_cache.pop(next(iter(_blast_cache)))
    return res


@app.get("/api/py/blast/{rid}")
def blast_check(rid: str):
    if not re.match(RID_RE, rid):
        raise ApiError(400, "That doesn't look like a BLAST request ID.")
    if rid in _blast_cache:
        return {"status": "READY", **_blast_cache[rid]}
    if blast.is_ebi(rid):
        try:
            st = blast.status_ebi(rid)
        except Exception as e:  # noqa: BLE001
            raise ApiError(502, "Could not reach EMBL-EBI to check the search.", str(e)[:300]) from e
        if st in ("RUNNING", "QUEUED"):
            return {"status": "WAITING", "wait": 5}
        if st != "FINISHED":
            raise ApiError(410, f"The search ended with status {st} at EMBL-EBI (jobs are kept 7 days). Please run it again.")
        try:
            return {"status": "READY", **_blast_result(rid)}
        except Exception as e:  # noqa: BLE001
            raise ApiError(502, "Could not download the BLAST results from EMBL-EBI.", str(e)[:300]) from e
    try:
        st = blast.status(rid)
    except blast.NotReady as e:
        return {"status": "WAITING", "wait": e.wait}
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "Could not reach NCBI BLAST to check the search.", str(e)[:300]) from e
    if st == "WAITING":
        return {"status": "WAITING", "wait": 60}
    if st in ("FAILED", "UNKNOWN"):
        raise ApiError(410, "NCBI reports this search failed or has expired (results are kept for about 36 hours). "
                            "Please run it again.")
    try:
        return {"status": "READY", **_blast_result(rid)}
    except blast.BlastError as e:
        raise ApiError(502, str(e)) from e
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "Could not download the BLAST results from NCBI.", str(e)[:300]) from e


class BlastExplainIn(BaseModel):
    rid: str = Field(pattern=RID_RE)
    context: str = Field("", max_length=1000)


@app.post("/api/py/blast/explain")
def blast_explain(body: BlastExplainIn, req: Request):
    # The server reads the hits from NCBI itself, so the AI only sees NCBI's numbers.
    try:
        res = _blast_result(body.rid)
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "Could not read the BLAST results to explain them.", str(e)[:300]) from e
    if not res["hits"]:
        raise ApiError(400, "There are no hits to explain.")
    return _ai_call(ai.explain_results, req, "NCBI BLAST similarity search", blast.summary_for_ai(res), body.context)


# ---------------------------------------------------------------- gene expression
class GeoSource(BaseModel):
    gse: str = Field(pattern=r"^GSE\d{2,8}$")
    source: str = Field(max_length=120)
    organism: str = Field("", max_length=120)


class ExpressionIn(BaseModel):
    text: str = Field("", max_length=4_200_000)
    geo: GeoSource | None = None
    control: list[str] = Field(min_length=2, max_length=200)
    treatment: list[str] = Field(min_length=2, max_length=200)
    data_type: Literal["auto", "counts", "log", "linear"] = "auto"
    method: Literal["welch", "deseq2"] = "welch"
    log2fc: float = Field(1.0, ge=0, le=10)
    fdr: float = Field(0.05, gt=0, le=1)
    min_mean: float = Field(0.0, ge=0, le=1e6)


_expr_cache: dict[str, dict] = {}


def _expression(body: ExpressionIn) -> dict:
    key = hashlib.sha1(body.model_dump_json(exclude={"context"}).encode()).hexdigest()
    if key in _expr_cache:  # e.g. the AI explanation right after an analysis: reuse, don't recompute DESeq2
        return _expr_cache[key]
    res = _expression_run(body)
    _expr_cache[key] = res
    while len(_expr_cache) > 6:
        _expr_cache.pop(next(iter(_expr_cache)))
    return res


def _expression_run(body: ExpressionIn) -> dict:
    try:
        if body.geo:
            genes, samples, raw, kind, note = geo.load(body.geo.gse, body.geo.source, body.geo.organism)
            return expression.analyse_matrix(genes, samples, raw, body.control, body.treatment,
                                             "counts" if kind == "counts" and body.data_type == "auto" else body.data_type,
                                             body.log2fc, body.fdr, body.min_mean, body.method,
                                             f"GEO {body.geo.gse} — {note}")
        if not body.text.strip():
            raise expression.ExpressionError("Upload a table or choose a GEO dataset.")
        return expression.analyse(body.text, body.control, body.treatment, body.data_type,
                                  body.log2fc, body.fdr, body.min_mean, body.method)
    except (expression.ExpressionError, geo.GeoError) as e:
        raise ApiError(400, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "Couldn't download the GEO data from NCBI. Please try again.", str(e)[:300]) from e


@app.get("/api/py/expression/example")
def expression_example():
    return Response(expression.example_table(), media_type="text/csv")


@app.post("/api/py/expression")
def expression_analyse(body: ExpressionIn, req: Request):
    _consume("expression", req)
    return _expression(body)


class ExpressionExplainIn(ExpressionIn):
    context: str = Field("", max_length=1000)


@app.get("/api/py/geo/search")
def geo_search(req: Request, q: str = Query(..., max_length=200), organism: str = Query("", max_length=80), rnaseq: bool = False):
    _consume("ncbi", req)
    try:
        return {"results": geo.search(q, organism, rnaseq), "source": "NCBI GEO", "label": "database"}
    except geo.GeoError as e:
        raise ApiError(400, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "NCBI GEO didn't respond. Please try again.", str(e)[:300]) from e


@app.get("/api/py/geo/{gse}")
def geo_series(gse: str, req: Request):
    _consume("ncbi", req)
    try:
        return geo.series(gse)
    except geo.GeoError as e:
        raise ApiError(404, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "NCBI GEO didn't respond. Please try again.", str(e)[:300]) from e


class EnrichIn(BaseModel):
    genes: list[str] = Field(min_length=3, max_length=3000)
    organism: str = Field("hsapiens", max_length=20)
    background: list[str] | None = Field(None, max_length=60000)


@app.get("/api/py/enrich/organisms")
def enrich_organisms():
    return {k: v[0] for k, v in enrich.ORGANISMS.items()}


@app.post("/api/py/enrich")
def enrichment(body: EnrichIn, req: Request):
    _consume("ncbi", req)
    try:
        return enrich.run(body.genes, body.organism, body.background)
    except enrich.EnrichError as e:
        raise ApiError(400, str(e)) from e


@app.post("/api/py/expression/explain")
def expression_explain(body: ExpressionExplainIn, req: Request):
    # Recomputed here so the AI only sees numbers this server produced.
    r = _expression(body)
    return _ai_call(ai.explain_results, req, "two-group differential gene expression",
                    expression.summary_for_ai(r), body.context)


# ---------------------------------------------------------------- phylogenetics (MSA + trees)
class PhyloFetchIn(BaseModel):
    accessions: list[str] = Field(min_length=1, max_length=30)
    db: Literal["nucleotide", "protein"] = "protein"


@app.post("/api/py/phylo/fetch")
def phylo_fetch(body: PhyloFetchIn, req: Request):
    _consume("ncbi", req)
    out, failed = [], []
    for acc in body.accessions:
        acc = acc.strip()
        if not re.fullmatch(r"[A-Za-z0-9_.]{3,30}", acc):
            failed.append(acc)
            continue
        try:
            rid, desc, seq = ncbi.fetch_sequence(acc, db=body.db)
            org = re.search(r"\[([^\]]+)\]\s*$", desc)
            sp = re.match(r"^(?:sp|tr)\|[^|]+\|(\S+)", rid)
            if sp:
                label = sp.group(1)                                   # e.g. INS_HUMAN
            elif org:
                label = f"{org.group(1).replace(' ', '_')}_{rid}"     # e.g. Homo_sapiens_NM_000207.3
            else:
                label = rid
            out.append(f">{re.sub(r'[^A-Za-z0-9_.-]', '_', label)} {desc}\n{seq}")
        except Exception:  # noqa: BLE001
            failed.append(acc)
    if not out:
        raise ApiError(404, "None of those accessions could be fetched from NCBI.")
    return {"fasta": "\n".join(out), "failed": failed, "label": "database"}


class PhyloAlignIn(BaseModel):
    fasta: str = Field(max_length=MAX_TEXT)


@app.post("/api/py/phylo/align")
def phylo_align(body: PhyloAlignIn, req: Request):
    try:
        phylo.clean_records(body.fasta)
    except phylo.PhyloError as e:
        raise ApiError(400, str(e)) from e
    _consume("blast", req)  # shares the fair-use budget for jobs run at EMBL-EBI
    try:
        return phylo.submit(body.fasta)
    except phylo.PhyloError as e:
        raise ApiError(502, str(e)) from e
    except requests.RequestException as e:
        raise ApiError(502, "Couldn't reach EMBL-EBI for the alignment.", str(e)[:300]) from e


_aln_cache: dict[str, str] = {}


@app.get("/api/py/phylo/{job}/status")
def phylo_status(job: str):
    if not phylo.JOB_RE.match(job):
        raise ApiError(400, "Unknown alignment job.")
    if job in _aln_cache:
        return {"status": "FINISHED"}
    try:
        return {"status": phylo.status(job)}
    except requests.RequestException as e:
        raise ApiError(502, "Couldn't reach EMBL-EBI.", str(e)[:300]) from e


class PhyloTreeIn(BaseModel):
    job: str = Field(pattern=r"^clustalo-[A-Za-z0-9-]{10,80}$")
    stype: Literal["dna", "protein"]
    method: Literal["nj", "upgma"] = "nj"
    model: Literal["p", "jc", "poisson"] = "p"
    bootstrap: int = Field(0, ge=0, le=1000)


@app.post("/api/py/phylo/tree")
def phylo_tree(body: PhyloTreeIn):
    try:
        if body.job not in _aln_cache:
            if phylo.status(body.job) != "FINISHED":
                raise ApiError(409, "The alignment isn't finished yet.")
            _aln_cache[body.job] = phylo.fetch_alignment(body.job)
            while len(_aln_cache) > 50:
                _aln_cache.pop(next(iter(_aln_cache)))
        return phylo.build(_aln_cache[body.job], body.stype, body.method, body.model, body.bootstrap)
    except requests.RequestException as e:
        raise ApiError(502, "Couldn't download the alignment from EMBL-EBI.", str(e)[:300]) from e
    except ValueError as e:
        raise ApiError(400, f"Couldn't build a tree from this alignment: {e}") from e


# ---------------------------------------------------------------- PubMed
@app.get("/api/py/pubmed")
def pubmed(q: str, req: Request, n: int = 10, sort: Literal["relevance", "pub_date"] = "relevance"):
    q = q.strip()[:300]
    if len(q) < 2:
        raise ApiError(400, "Type a search term.")
    _consume("ncbi", req)
    try:
        papers = ncbi.fetch_papers(ncbi.search_pubmed(q, max(1, min(n, 30)), sort))
    except Exception as e:
        raise ApiError(502, "PubMed didn't respond. Please try again.", str(e)[:300]) from e
    return {"papers": [{**asdict(p), "url": p.url} for p in papers], "label": "database"}


# ---------------------------------------------------------------- AI
def _ai_call(fn, req: Request, *args):
    if not ai.available():
        raise ApiError(503, "AI explanations are not configured on this server.")
    remaining = _consume("ai", req)
    try:
        resp = fn(*args)
    except ai.AIUnavailable as e:
        raise ApiError(503, str(e), getattr(e, "details", "")[:1500]) from e
    return {"text": resp.text, "model": resp.model, "provider": resp.provider,
            "remaining": remaining, "label": "ai"}


class ExplainIn(BaseModel):
    kind: Literal["dna", "protein"]
    text: str = Field(max_length=MAX_TEXT)
    record_id: str | None = None
    min_orf: int = Field(30, ge=10, le=1000)
    table: Literal[1, 2, 3, 4, 5, 11] = 1
    context: str = Field("", max_length=500)


@app.post("/api/py/explain")
def explain(body: ExplainIn, req: Request):
    # Recompute server-side: the AI only ever sees numbers this server produced.
    if body.kind == "dna":
        _, r = _dna(DnaIn(text=body.text, min_orf=body.min_orf, table=body.table, record_id=body.record_id))
        summary, kind = dna.summary_for_ai(r), "DNA sequence analysis"
    else:
        _, r = _protein(ProteinIn(text=body.text, record_id=body.record_id))
        summary, kind = protein.summary_for_ai(r), "protein physicochemical analysis"
    return _ai_call(ai.explain_results, req, kind, summary, body.context)


class ChatMsg(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=8000)


class ChatIn(BaseModel):
    messages: list[ChatMsg] = Field(min_length=1, max_length=20)


@app.post("/api/py/chat")
def chat(body: ChatIn, req: Request):
    *history, last = body.messages
    if last.role != "user":
        raise ApiError(400, "The last message must be from the user.")
    return _ai_call(ai.ask, req, last.content, [m.model_dump() for m in history[-10:]])


class SummariseIn(BaseModel):
    title: str = Field(max_length=500)
    text: str = Field(min_length=50, max_length=200_000)


@app.post("/api/py/summarise")
def summarise(body: SummariseIn, req: Request):
    return _ai_call(ai.summarise_paper, req, body.title, body.text)


@app.post("/api/py/pdf-text")
async def pdf_text(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > 4_000_000:
        raise ApiError(413, "Please upload a PDF under 4 MB.")
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        text = "\n".join((p.extract_text() or "") for p in reader.pages)
        title = (reader.metadata.title if reader.metadata and reader.metadata.title else file.filename) or "Uploaded paper"
    except Exception as e:
        raise ApiError(400, "Could not read this PDF.", str(e)[:300]) from e
    if len(text.strip()) < 200:
        raise ApiError(400, "Very little text could be extracted — it may be a scanned PDF.")
    return {"title": str(title)[:300], "text": text[:200_000], "pages": len(reader.pages), "chars": len(text)}


# ---------------------------------------------------------------- reports
class ReportItemIn(BaseModel):
    title: str = Field(max_length=300)
    kind: str = Field(max_length=80)
    computed: str = Field("", max_length=50_000)
    software: str = Field("", max_length=200)
    ai_text: str = Field("", max_length=50_000)
    ai_model: str = Field("", max_length=200)
    sources: list[str] = Field(default_factory=list, max_length=20)


class ReportIn(BaseModel):
    title: str = Field("BioNexus analysis report", max_length=200)
    author: str = Field("", max_length=200)
    format: Literal["pdf", "md"] = "pdf"
    items: list[ReportItemIn] = Field(min_length=1, max_length=50)


@app.post("/api/py/report")
def build_report(body: ReportIn):
    items = [report.ReportItem(**i.model_dump()) for i in body.items]
    md = report.to_markdown(items, body.title, body.author)
    if body.format == "md":
        return Response(md, media_type="text/markdown",
                        headers={"Content-Disposition": 'attachment; filename="bionexus_report.md"'})
    return Response(report.to_pdf(md), media_type="application/pdf",
                    headers={"Content-Disposition": 'attachment; filename="bionexus_report.pdf"'})
