"""BioNexus compute service (runs on a Hugging Face Space, CPU).

Heavy analyses that don't fit the website's serverless functions: Scanpy single-cell workflow,
ESM-2 protein language model, and BioNexus's own trained models. Long jobs run one at a time in a
background worker; the browser polls /jobs/{id}.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import traceback
import uuid
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from bnx import own_models

VERSION = "1.0.0"
app = FastAPI(title="BioNexus compute", version=VERSION, docs_url="/docs")
ORIGINS = os.environ.get("ALLOWED_ORIGINS", "https://bionexus.co.ke,https://www.bionexus.co.ke,http://localhost:3000").split(",")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])

# ------------------------------------------------------------------ fair use
LIMITS = {"singlecell": 6, "esm": 20, "light": 120}
_hits: dict[str, deque] = defaultdict(deque)
_hlock = threading.Lock()


def _limit(req: Request, kind: str):
    ip = (req.headers.get("x-forwarded-for", "").split(",")[0].strip() or (req.client.host if req.client else "")) or "?"
    key = hashlib.sha256(f"bnx:{kind}:{ip}".encode()).hexdigest()[:16]
    now = time.time()
    with _hlock:
        q = _hits[key]
        while q and now - q[0] > 3600:
            q.popleft()
        if len(q) >= LIMITS[kind]:
            raise HTTPException(429, f"Fair-use limit reached ({LIMITS[kind]} per hour for this analysis). Please try again later.")
        q.append(now)


# ------------------------------------------------------------------ jobs
_pool = ThreadPoolExecutor(max_workers=1)
# On hosts that only give CPU while a request is open (Google Cloud Run default), run jobs inside the request.
SYNC_JOBS = os.environ.get("SYNC_JOBS", "") == "1" or "K_SERVICE" in os.environ  # K_SERVICE is set by Cloud Run
_run_lock = threading.Lock()
_jobs: dict[str, dict] = {}
_jlock = threading.Lock()


def _submit(kind: str, fn, *args, **kw) -> dict:
    jid = uuid.uuid4().hex
    with _jlock:
        for k in [k for k, j in _jobs.items() if time.time() - j["created"] > 3600]:
            _jobs.pop(k, None)
        queued = sum(1 for j in _jobs.values() if j["status"] in ("queued", "running"))
        if queued >= 8:
            raise HTTPException(503, "The free compute server is busy. Please try again in a few minutes.")
        _jobs[jid] = {"id": jid, "kind": kind, "status": "queued", "progress": "Waiting in the queue", "created": time.time(), "result": None, "error": ""}

    def progress(msg):
        _jobs[jid]["progress"] = msg

    def work():
      with _run_lock:  # one heavy analysis at a time on a small server
        _jobs[jid]["status"] = "running"
        try:
            _jobs[jid]["result"] = fn(*args, progress=progress, **kw)
            _jobs[jid]["status"] = "done"
        except (ValueError, own_models.ModelError) as e:
            _jobs[jid].update(status="error", error=str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            _jobs[jid].update(status="error", error=f"The analysis failed ({type(e).__name__}). Please check the input and try again.")

    if SYNC_JOBS:
        work()  # Cloud Run (request-based CPU): finish inside the request, the browser's first poll gets the result
    else:
        _pool.submit(work)
    return {"job": jid, "position": queued + 1}


@app.get("/jobs/{jid}")
def job(jid: str):
    j = _jobs.get(jid)
    if not j:
        raise HTTPException(404, "Unknown or expired job (results are kept for 1 hour).")
    return {k: v for k, v in j.items() if k != "created"} | {"elapsed": round(time.time() - j["created"], 1)}


@app.get("/")
@app.get("/health")
def health():
    return {"service": "BioNexus compute", "version": VERSION, "jobs_waiting": sum(1 for j in _jobs.values() if j["status"] in ("queued", "running")),
            "models": own_models.catalogue()}


@app.get("/models")
def models():
    return own_models.catalogue()


# ------------------------------------------------------------------ single cell
@app.post("/singlecell")
async def singlecell(req: Request, file: UploadFile | None = File(None), example: str = Form(""), min_genes: int = Form(200),
                     max_mt: float = Form(20.0), max_genes: int = Form(0), n_hvg: int = Form(2000), n_pcs: int = Form(30),
                     resolution: float = Form(0.8), predict_types: bool = Form(True)):
    _limit(req, "singlecell")
    from bnx import singlecell as sc_mod
    if example == "pbmc3k":
        adata = sc_mod.load_example()
    elif file is not None:
        raw = await file.read(200_000_001)
        if len(raw) > 200_000_000:
            raise HTTPException(413, "Files up to 200 MB.")
        try:
            adata = sc_mod.read_upload(file.filename or "upload", raw)
        except sc_mod.ScError as e:
            raise HTTPException(400, str(e)) from e
    else:
        raise HTTPException(400, "Upload a file or choose the example.")
    params = dict(min_genes=max(0, min_genes), max_mt=min(100.0, max(1.0, max_mt)), max_genes=max_genes or None,
                  n_hvg=min(5000, max(200, n_hvg)), n_pcs=min(50, max(5, n_pcs)), resolution=min(3.0, max(0.05, resolution)))
    predict = own_models.predict_pbmc_types if predict_types else None
    return await run_in_threadpool(_submit, "singlecell", sc_mod.run, adata, predict=predict, **params)


# ------------------------------------------------------------------ ESM-2
class SeqIn(BaseModel):
    sequence: str = Field(..., max_length=20000)
    variants: list[str] = Field(default_factory=list, max_length=10)
    offset: int = 1


@app.post("/esm/scan")
def esm_scan(body: SeqIn, req: Request):
    _limit(req, "esm")
    from bnx import esm
    try:
        esm.clean(body.sequence)
    except esm.EsmError as e:
        raise HTTPException(400, str(e)) from e

    def run(progress):
        progress("Running ESM-2 (650M) on your sequence")
        out = esm.scan(body.sequence)
        if body.variants:
            progress("Scoring your variants (masked marginals)")
            out["variants"] = esm.score_variants(body.sequence, body.variants, body.offset)
        return out
    return _submit("esm", run)


# ------------------------------------------------------------------ own models
@app.post("/predict/localisation")
def localisation(body: SeqIn, req: Request):
    _limit(req, "light")
    try:
        return own_models.predict_localisation(body.sequence)
    except own_models.ModelError as e:
        raise HTTPException(400, str(e)) from e


class DnaIn(BaseModel):
    sequence: str = Field(..., max_length=200_000)
    task: str = "promoter"
    step: int = 25


@app.post("/predict/dna")
def dna(body: DnaIn, req: Request):
    _limit(req, "light")
    try:
        return own_models.predict_dna(body.sequence, body.task, body.step)
    except own_models.ModelError as e:
        raise HTTPException(400, str(e)) from e
