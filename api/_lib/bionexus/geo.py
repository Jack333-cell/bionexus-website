"""NCBI GEO: search series, read sample information, and load expression tables.

Two kinds of data are loaded:
  * "counts" — NCBI-generated RNA-seq raw counts (GeneID rows), mapped to gene symbols with NCBI gene_info.
  * "array"  — the series matrix (normalised values per probe), mapped to genes with the GEO platform
               annotation (GPLxxx.annot); several probes for one gene are collapsed to the probe with the
               highest mean.
Downloads are cached in /tmp while the server instance is warm.
"""
from __future__ import annotations

import gzip
import hashlib
import io
import os
import re
import time
import zlib

import numpy as np
import requests

FTP = "https://ftp.ncbi.nlm.nih.gov"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
CACHE = "/tmp/bionexus-geo"
MAX_DOWNLOAD = 90 * 1024 * 1024
UA = {"User-Agent": "BioNexus/1.0 (https://bionexus.co.ke; hello@bionexus.co.ke)"}
GSE_RE = re.compile(r"^GSE\d{2,8}$", re.I)
GENE_INFO = {  # taxon name -> NCBI gene_info file
    "Homo sapiens": "Mammalia/Homo_sapiens", "Mus musculus": "Mammalia/Mus_musculus",
    "Rattus norvegicus": "Mammalia/Rattus_norvegicus", "Danio rerio": "Non-mammalian_vertebrates/Danio_rerio",
    "Drosophila melanogaster": "Invertebrates/Drosophila_melanogaster", "Bos taurus": "Mammalia/Bos_taurus",
    "Sus scrofa": "Mammalia/Sus_scrofa", "Gallus gallus": "Non-mammalian_vertebrates/Gallus_gallus",
}
_last = 0.0


class GeoError(RuntimeError):
    pass


def _eutils(path: str, **params) -> dict:
    global _last
    wait = 0.35 - (time.time() - _last)
    if wait > 0:
        time.sleep(wait)
    _last = time.time()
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


def _download(url: str) -> bytes:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
    if os.path.exists(path):
        with open(path, "rb") as f:
            return f.read()
    with requests.get(url, stream=True, timeout=90, headers=UA) as r:
        if r.status_code == 404:
            raise GeoError("File not found on the NCBI server.")
        r.raise_for_status()
        buf = io.BytesIO()
        for chunk in r.iter_content(1 << 16):
            buf.write(chunk)
            if buf.tell() > MAX_DOWNLOAD:
                raise GeoError("This GEO dataset is too large to analyse on the web (over 90 MB).")
    data = buf.getvalue()
    with open(path, "wb") as f:
        f.write(data)
    return data


def _series_dir(gse: str) -> str:
    num = gse[3:]
    stub = "GSE" + (num[:-3] if len(num) > 3 else "") + "nnn"
    return f"{FTP}/geo/series/{stub}/{gse}"


# ---------------------------------------------------------------- search
def search(term: str, organism: str = "", rnaseq_only: bool = False, limit: int = 20) -> list[dict]:
    t = term.strip()
    if not t:
        raise GeoError("Type a topic (e.g. 'breast cancer tamoxifen') or a GSE accession.")
    if GSE_RE.match(t):
        q = f"{t.upper()}[ACCN] AND gse[ETYP]"
    else:
        q = f"({t}) AND gse[ETYP]"
        if organism.strip():
            q += f' AND "{organism.strip()}"[orgn]'
        if rnaseq_only:
            q += ' AND "expression profiling by high throughput sequencing"[gdstype]'
        else:
            q += ' AND ("expression profiling by array"[gdstype] OR "expression profiling by high throughput sequencing"[gdstype])'
    ids = _eutils("esearch.fcgi", db="gds", term=q, retmax=limit)["esearchresult"].get("idlist", [])
    if not ids:
        return []
    res = _eutils("esummary.fcgi", db="gds", id=",".join(ids))["result"]
    out = []
    for uid in res.get("uids", []):
        r = res[uid]
        out.append({
            "accession": r.get("accession"), "title": r.get("title"), "summary": (r.get("summary") or "")[:500],
            "type": r.get("gdstype"), "n_samples": r.get("n_samples"), "organism": r.get("taxon"),
            "platforms": ["GPL" + g for g in (r.get("gpl") or "").split(";") if g],
            "date": r.get("pdat"), "pubmed": r.get("pubmedids", [])[:3],
            "url": f"https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc={r.get('accession')}",
        })
    return out


# ---------------------------------------------------------------- series information
def _summary(gse: str) -> dict:
    ids = _eutils("esearch.fcgi", db="gds", term=f"{gse}[ACCN] AND gse[ETYP]")["esearchresult"].get("idlist", [])
    if not ids:
        raise GeoError(f"{gse} was not found in GEO.")
    res = _eutils("esummary.fcgi", db="gds", id=ids[0])["result"]
    return res[res["uids"][0]]


def _counts_file(gse: str) -> str | None:
    num = gse[3:]
    stub = "GSE" + (num[:-3] if len(num) > 3 else "") + "nnn"
    url = f"{FTP}/geo/rnaseq_counts/{stub}/"
    try:
        r = requests.get(url, timeout=30, headers=UA)
        if not r.ok:
            return None
        m = re.search(rf'href="({gse}_raw_counts_[^"]+_NCBI\.tsv\.gz)"', r.text)
        return url + m.group(1) if m else None
    except requests.RequestException:
        return None


def _matrix_files(gse: str) -> list[str]:
    try:
        r = requests.get(f"{_series_dir(gse)}/matrix/", timeout=30, headers=UA)
        if not r.ok:
            return []
        return [f"{_series_dir(gse)}/matrix/{f}" for f in sorted(set(re.findall(r'href="([^"]+_series_matrix\.txt\.gz)"', r.text)))]
    except requests.RequestException:
        return []


def _matrix_header(url: str, max_bytes: int = 6 * 1024 * 1024) -> list[str]:
    """Stream the start of a gzipped series matrix and return its header lines (sample metadata)."""
    d = zlib.decompressobj(16 + zlib.MAX_WBITS)
    text, got = "", 0
    with requests.get(url, stream=True, timeout=60, headers=UA) as r:
        r.raise_for_status()
        for chunk in r.iter_content(1 << 15):
            got += len(chunk)
            text += d.decompress(chunk).decode("utf-8", "replace")
            if "!series_matrix_table_begin" in text or got > max_bytes:
                break
    return text.split("!series_matrix_table_begin")[0].splitlines()


def _split(line: str) -> list[str]:
    return [x.strip().strip('"') for x in line.split("\t")[1:]]


def series(gse: str) -> dict:
    gse = gse.strip().upper()
    if not GSE_RE.match(gse):
        raise GeoError("A GEO series accession looks like GSE164073.")
    s = _summary(gse)
    samples = [{"gsm": x.get("accession"), "title": x.get("title", ""), "characteristics": ""} for x in s.get("samples", [])]
    by_gsm = {x["gsm"]: x for x in samples}
    sources = []
    counts = _counts_file(gse)
    if counts:
        sources.append({"id": "counts", "label": "RNA-seq raw counts (NCBI-generated)", "url": counts})
    for m in _matrix_files(gse):
        plat = re.search(r"-(GPL\d+)_series", m)
        sources.append({"id": "matrix:" + m.rsplit("/", 1)[1], "label": f"Series matrix{' ' + plat.group(1) if plat else ''} (normalised values)", "url": m})
    # sample characteristics from the first matrix header
    mats = [x for x in sources if x["id"].startswith("matrix:")]
    if mats:
        try:
            head = _matrix_header(mats[0]["url"])
            gsms, chars, titles = [], [], []
            for ln in head:
                if ln.startswith("!Sample_geo_accession"):
                    gsms = _split(ln)
                elif ln.startswith("!Sample_title"):
                    titles = _split(ln)
                elif ln.startswith("!Sample_characteristics_ch1") or ln.startswith("!Sample_source_name_ch1"):
                    chars.append(_split(ln))
            for i, g in enumerate(gsms):
                info = "; ".join(c[i] for c in chars if i < len(c) and c[i])
                if g in by_gsm:
                    by_gsm[g]["characteristics"] = info[:300]
                    if not by_gsm[g]["title"] and i < len(titles):
                        by_gsm[g]["title"] = titles[i]
                else:
                    by_gsm[g] = {"gsm": g, "title": titles[i] if i < len(titles) else "", "characteristics": info[:300]}
                    samples.append(by_gsm[g])
        except Exception:  # noqa: BLE001 — metadata is a convenience
            pass
    return {
        "accession": gse, "title": s.get("title"), "summary": s.get("summary", ""), "type": s.get("gdstype"),
        "organism": s.get("taxon"), "n_samples": s.get("n_samples"), "samples": samples, "sources": sources,
        "url": f"https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc={gse}", "label": "database",
        "source": "NCBI GEO",
    }


# ---------------------------------------------------------------- loading data
def _gene_symbols(organism: str) -> dict[str, str]:
    key = next((k for k in GENE_INFO if k.lower() in (organism or "").lower()), None)
    if not key:
        return {}
    raw = gzip.decompress(_download(f"{FTP}/gene/DATA/GENE_INFO/{GENE_INFO[key]}.gene_info.gz")).decode("utf-8", "replace")
    out = {}
    for ln in raw.splitlines()[1:]:
        p = ln.split("\t", 3)
        if len(p) > 2:
            out[p[1]] = p[2]
    return out


def _platform_symbols(gpl: str) -> dict[str, str]:
    num = gpl[3:]
    stub = "GPL" + (num[:-3] if len(num) > 3 else "") + "nnn"
    try:
        raw = gzip.decompress(_download(f"{FTP}/geo/platforms/{stub}/{gpl}/annot/{gpl}.annot.gz")).decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        return {}
    lines = raw.splitlines()
    start = next((i for i, l in enumerate(lines) if l.startswith("ID\t")), None)
    if start is None:
        return {}
    cols = lines[start].split("\t")
    try:
        sym = cols.index("Gene symbol")
    except ValueError:
        return {}
    out = {}
    for l in lines[start + 1:]:
        if l.startswith("!"):
            break
        p = l.split("\t")
        if len(p) > sym and p[sym] and "///" not in p[sym]:
            out[p[0]] = p[sym]
    return out


def load(gse: str, source: str, organism: str = "") -> tuple[list[str], list[str], np.ndarray, str, str]:
    """Return (genes, samples, matrix genes×samples, kind 'counts'|'array', note)."""
    gse = gse.strip().upper()
    if not GSE_RE.match(gse):
        raise GeoError("A GEO series accession looks like GSE164073.")
    if source == "counts":
        url = _counts_file(gse)
        if not url:
            raise GeoError(f"NCBI has not generated RNA-seq counts for {gse}.")
        text = gzip.decompress(_download(url)).decode("utf-8", "replace").splitlines()
        samples = text[0].split("\t")[1:]
        ids, rows = [], []
        for ln in text[1:]:
            p = ln.split("\t")
            if len(p) == len(samples) + 1:
                ids.append(p[0])
                rows.append([float(x) for x in p[1:]])
        m = np.array(rows, dtype=float)
        sym = _gene_symbols(organism)
        genes, seen = [], set()
        for gid in ids:
            g = sym.get(gid, gid)
            if g in seen:
                g = f"{g}_{gid}"
            seen.add(g)
            genes.append(g)
        note = (f"NCBI-generated raw counts ({url.rsplit('/', 1)[1]}); GeneIDs mapped to symbols with NCBI gene_info."
                if sym else f"NCBI-generated raw counts ({url.rsplit('/', 1)[1]}); genes shown as NCBI GeneIDs.")
        return genes, samples, m, "counts", note
    if source.startswith("matrix:"):
        fname = source.split(":", 1)[1]
        if not re.fullmatch(r"GSE\d+(-GPL\d+)?_series_matrix\.txt\.gz", fname):
            raise GeoError("Unknown series matrix file.")
        text = gzip.decompress(_download(f"{_series_dir(gse)}/matrix/{fname}")).decode("utf-8", "replace").splitlines()
        gpl = ""
        for ln in text:
            if ln.startswith("!Series_platform_id"):
                gpl = _split(ln)[0]
                break
        try:
            a = text.index("!series_matrix_table_begin")
            b = text.index("!series_matrix_table_end")
        except ValueError as e:
            raise GeoError("This series matrix has no data table.") from e
        rows = text[a + 1: b]
        if len(rows) < 3:
            raise GeoError("This series matrix has no expression values (common for RNA-seq; try the counts source).")
        samples = _split(rows[0])
        probes, vals = [], []
        for ln in rows[1:]:
            p = ln.split("\t")
            if len(p) != len(samples) + 1:
                continue
            try:
                vals.append([float(x) if x.strip().strip('"') not in ("", "null", "NA", "NaN") else np.nan for x in p[1:]])
            except ValueError:
                continue
            probes.append(p[0].strip('"'))
        m = np.array(vals, dtype=float)
        sym = _platform_symbols(gpl) if gpl else {}
        if not sym:
            return probes, samples, m, "array", f"Series matrix {fname}; probe IDs kept (no gene annotation for {gpl or 'this platform'})."
        best: dict[str, int] = {}
        means = np.nanmean(m, axis=1)
        for i, pr in enumerate(probes):
            g = sym.get(pr)
            if not g or not np.isfinite(means[i]):
                continue
            if g not in best or means[i] > means[best[g]]:
                best[g] = i
        idx = sorted(best.values())
        genes = [sym[probes[i]] for i in idx]
        note = (f"Series matrix {fname} ({gpl}); {len(probes):,} probes mapped to {len(genes):,} genes with the GEO "
                f"platform annotation (highest-mean probe kept per gene).")
        return genes, samples, m[idx], "array", note
    raise GeoError("Choose a data source for this series.")
