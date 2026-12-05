"""Single-cell RNA-seq clustering on the BioNexus server (the standard Seurat/Scanpy steps).

QC → filter cells/genes → normalise to 10,000 counts per cell → log1p → highly variable genes
(Seurat "dispersion" method, as Scanpy flavor="seurat") → scale (clip 10) → PCA → shared-nearest-
neighbour graph (k = 15, Jaccard weights, as Seurat) → Leiden clustering (leidenalg) → t-SNE map →
Wilcoxon rank-sum marker genes (one cluster vs the rest, Benjamini-Hochberg). Optional cell-type
prediction with the BioNexus PBMC model (logistic regression; data/pbmc_celltype.json).
"""
from __future__ import annotations

import gzip
import io
import json
import os
import tarfile
import tempfile
import zipfile

import numpy as np
import pandas as pd
import requests
from scipy import sparse, stats

DATA = os.path.join(os.path.dirname(__file__), "data")
MAX_CELLS = 10_000
EXAMPLE_URL = "https://exampledata.scverse.org/scanpy/pbmc3k_raw.h5ad"


class ScError(ValueError):
    pass


class Counts:
    def __init__(self, x: sparse.csr_matrix, cells: list[str], genes: list[str]):
        self.x, self.cells, self.genes = x.tocsr().astype(np.float32), [str(c) for c in cells], [str(g) for g in genes]


def _unique(names: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out = []
    for n in names:
        if n in seen:
            seen[n] += 1
            out.append(f"{n}-{seen[n]}")
        else:
            seen[n] = 0
            out.append(n)
    return out


def _h5_index(group) -> list[str]:
    import h5py
    if isinstance(group, h5py.Dataset):  # legacy h5ad: obs/var stored as a structured array
        arr = group[:]
        names = arr.dtype.names
        v = arr["index"] if "index" in names else arr[names[0]]
    else:
        key = group.attrs.get("_index", "_index")
        key = key.decode() if isinstance(key, bytes) else key
        v = group[key][:]
    return [x.decode() if isinstance(x, bytes) else str(x) for x in v]


def _read_h5ad(path: str) -> Counts:
    """Minimal .h5ad reader (h5py): X (or layers/counts) as CSR/CSC/dense, obs and var names."""
    import h5py
    with h5py.File(path, "r") as f:
        node = f["layers"]["counts"] if "layers" in f and "counts" in f["layers"] else f["X"]
        if isinstance(node, h5py.Dataset):
            x = sparse.csr_matrix(node[:])
        else:
            enc = node.attrs.get("encoding-type", node.attrs.get("h5sparse_format", "csr_matrix"))
            enc = enc.decode() if isinstance(enc, bytes) else enc
            shape = tuple(node.attrs.get("shape", node.attrs.get("h5sparse_shape")))
            cls = sparse.csc_matrix if "csc" in str(enc) else sparse.csr_matrix
            x = cls((node["data"][:], node["indices"][:], node["indptr"][:]), shape=shape)
        cells, genes = _h5_index(f["obs"]), _h5_index(f["var"])
    return Counts(sparse.csr_matrix(x), cells, _unique(genes))


def _read_10x_h5(path: str) -> Counts:
    import h5py
    with h5py.File(path, "r") as f:
        g = f["matrix"] if "matrix" in f else f[list(f.keys())[0]]
        shape = tuple(g["shape"][:])
        m = sparse.csc_matrix((g["data"][:], g["indices"][:], g["indptr"][:]), shape=shape)  # genes × cells
        bc = [b.decode() for b in g["barcodes"][:]]
        if "features" in g:
            names = [n.decode() for n in g["features"]["name"][:]]
        else:
            names = [n.decode() for n in g["gene_names"][:]]
    return Counts(m.T.tocsr(), bc, _unique(names))


def _read_mtx_dir(root: str) -> Counts:
    from scipy.io import mmread
    files = {f.replace(".gz", ""): os.path.join(root, f) for f in os.listdir(root)}
    op = lambda p: gzip.open(p, "rt") if p.endswith(".gz") else open(p)
    m = mmread(files["matrix.mtx"] if files["matrix.mtx"].endswith(".mtx") else files["matrix.mtx"])
    with op(files.get("features.tsv") or files["genes.tsv"]) as f:
        genes = [l.rstrip("\n").split("\t") for l in f]
    with op(files["barcodes.tsv"]) as f:
        bc = [l.strip() for l in f]
    names = [g[1] if len(g) > 1 else g[0] for g in genes]
    return Counts(sparse.csr_matrix(m).T.tocsr(), bc, _unique(names))


def read_upload(name: str, raw: bytes) -> Counts:
    low = name.lower()
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "upload")
        with open(path, "wb") as f:
            f.write(raw)
        try:
            if low.endswith(".h5ad"):
                c = _read_h5ad(path)
            elif low.endswith(".h5"):
                c = _read_10x_h5(path)
            elif low.endswith((".zip", ".tar.gz", ".tgz", ".tar")):
                out = os.path.join(d, "x")
                if low.endswith(".zip"):
                    zipfile.ZipFile(path).extractall(out)
                else:
                    tarfile.open(path).extractall(out, filter="data")
                root = next((r for r, _, fs in os.walk(out) if any(f.startswith("matrix.mtx") for f in fs)), None)
                if not root:
                    raise ScError("No matrix.mtx(.gz) in the archive. Zip the 10x 'filtered_feature_bc_matrix' folder.")
                c = _read_mtx_dir(root)
            elif any(low.endswith(e) for e in (".csv", ".tsv", ".txt", ".csv.gz", ".tsv.gz", ".txt.gz")):
                txt = gzip.decompress(raw) if low.endswith(".gz") else raw
                df = pd.read_csv(io.BytesIO(txt), sep="," if ".csv" in low else "\t", index_col=0)
                if df.shape[0] > df.shape[1]:  # genes × cells
                    df = df.T
                c = Counts(sparse.csr_matrix(df.values), list(df.index), _unique([str(g) for g in df.columns]))
            else:
                raise ScError("Upload a 10x .h5, an .h5ad, a zipped 10x matrix folder, or a CSV/TSV count table.")
        except ScError:
            raise
        except Exception as e:  # noqa: BLE001
            raise ScError(f"Couldn't read that file ({type(e).__name__}). Check the format.") from e
    return c


def load_example() -> Counts:
    path = "/tmp/pbmc3k_raw.h5ad"
    if not os.path.exists(path):
        r = requests.get(EXAMPLE_URL, timeout=60)
        r.raise_for_status()
        with open(path, "wb") as f:
            f.write(r.content)
    return _read_h5ad(path)


def _hvg_seurat(log_x: sparse.csr_matrix, n_top: int) -> np.ndarray:
    """Scanpy flavor='seurat': normalised dispersion of expm1(log data) within 20 mean bins."""
    e = log_x.expm1() if hasattr(log_x, "expm1") else log_x.copy()
    mean = np.asarray(e.mean(axis=0)).ravel()
    sq = np.asarray(e.multiply(e).mean(axis=0)).ravel()
    var = (sq - mean ** 2) * e.shape[0] / max(e.shape[0] - 1, 1)
    mean[mean == 0] = 1e-12
    disp = np.log(np.maximum(var / mean, 1e-12))
    lmean = np.log1p(mean)
    bins = pd.cut(lmean, 20)
    df = pd.DataFrame({"d": disp, "b": bins})
    g = df.groupby("b", observed=False)["d"]
    z = (df["d"] - g.transform("mean")) / g.transform("std").replace(0, np.nan)
    z = z.fillna(0).to_numpy(copy=True)
    z[mean <= 1e-12] = -np.inf
    return np.argsort(-z)[:n_top]


def _snn_leiden(pcs: np.ndarray, k: int, resolution: float) -> np.ndarray:
    import igraph as ig
    import leidenalg
    from sklearn.neighbors import NearestNeighbors
    nn = NearestNeighbors(n_neighbors=k).fit(pcs)
    idx = nn.kneighbors(return_distance=False)
    idx = np.hstack([np.arange(len(pcs))[:, None], idx])
    n = len(pcs)
    a = sparse.csr_matrix((np.ones(idx.size), (np.repeat(np.arange(n), idx.shape[1]), idx.ravel())), shape=(n, n))
    shared = a @ a.T  # shared neighbours
    shared = shared.tocoo()
    jac = shared.data / (2 * idx.shape[1] - shared.data)
    keep = (jac > 1 / 15) & (shared.row < shared.col)  # Seurat prune.SNN = 1/15
    g = ig.Graph(n=n, edges=list(zip(shared.row[keep].tolist(), shared.col[keep].tolist())), directed=False)
    g.es["weight"] = jac[keep].tolist()
    part = leidenalg.find_partition(g, leidenalg.RBConfigurationVertexPartition, weights="weight",
                                    resolution_parameter=resolution, seed=0, n_iterations=-1)
    labels = np.array(part.membership)
    # renumber by size, largest = 0
    order = {c: i for i, c in enumerate(pd.Series(labels).value_counts().index)}
    return np.array([order[c] for c in labels])


def _wilcoxon_markers(log_x: sparse.csr_matrix, genes: list[str], labels: np.ndarray, top: int = 10) -> list[dict]:
    dense = log_x.toarray()
    expressed = (dense > 0).mean(0) >= 0.01
    gi = np.where(expressed)[0]
    sub = dense[:, gi]
    ranks = stats.rankdata(sub, axis=0)
    n = len(labels)
    out = []
    for cl in sorted(set(labels)):
        m = labels == cl
        n1, n2 = int(m.sum()), int(n - m.sum())
        if n1 < 2 or n2 < 2:
            continue
        r1 = ranks[m].sum(0)
        u = r1 - n1 * (n1 + 1) / 2
        mu, sd = n1 * n2 / 2, np.sqrt(n1 * n2 * (n + 1) / 12)
        z = (u - mu) / sd
        p = 2 * stats.norm.sf(np.abs(z))
        padj = np.minimum(1, p * len(p) / (stats.rankdata(p, method="ordinal")))
        e1, e2 = np.expm1(sub[m]).mean(0), np.expm1(sub[~m]).mean(0)
        lfc = np.log2((e1 + 1e-9) / (e2 + 1e-9))
        best = np.argsort(-z)[:top]
        for j in best:
            out.append({"cluster": str(cl), "gene": genes[gi[j]], "score": round(float(z[j]), 3), "log2fc": round(float(lfc[j]), 3),
                        "padj": float(f"{padj[j]:.3g}"), "pct_in": round(float((sub[m, j] > 0).mean()), 3), "pct_out": round(float((sub[~m, j] > 0).mean()), 3)})
    return out


def predict_pbmc(log_x: sparse.csr_matrix, genes: list[str]) -> dict:
    b = json.load(open(os.path.join(DATA, "pbmc_celltype.json")))
    pos = {g: i for i, g in enumerate(genes)}
    cols = [pos.get(g, -1) for g in b["genes"]]
    used = sum(c >= 0 for c in cols)
    x = np.zeros((log_x.shape[0], len(cols)), dtype=np.float32)
    dense_cols = log_x[:, [c for c in cols if c >= 0]].toarray()
    x[:, [i for i, c in enumerate(cols) if c >= 0]] = dense_cols
    z = (x - np.array(b["mean"])) / np.array(b["scale"])
    logits = z @ np.array(b["coef"]).T + np.array(b["intercept"])
    p = np.exp(logits - logits.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return {"labels": np.array(b["classes"])[p.argmax(1)].tolist(), "confidence": p.max(1), "genes_used": f"{used}/{len(cols)}",
            "model": f"BioNexus {b['version']} (trained on 10x PBMC 3k; for human blood cells)", "metrics": b["metrics"]}


def run(c: Counts, min_genes: int = 200, min_cells: int = 3, max_mt: float = 20.0, max_genes: int | None = None,
        n_hvg: int = 2000, n_pcs: int = 30, resolution: float = 0.8, predict: bool = True) -> dict:
    from sklearn.decomposition import PCA
    from sklearn.manifold import TSNE
    x = c.x
    if x.shape[0] < 50:
        raise ScError("At least 50 cells are needed.")
    if x.data.size and not np.allclose(x.data[:1000], np.round(x.data[:1000])):
        raise ScError("This matrix looks normalised. Upload raw UMI counts.")
    genes = np.array(c.genes)
    mt = np.char.startswith(np.char.upper(genes.astype(str)), "MT-")
    total = np.asarray(x.sum(1)).ravel()
    ngenes = np.asarray((x > 0).sum(1)).ravel()
    pct_mt = np.asarray(x[:, mt].sum(1)).ravel() / np.maximum(total, 1) * 100
    before = {"cells": int(x.shape[0]), "genes": int(x.shape[1]), "median_genes": float(np.median(ngenes)),
              "median_counts": float(np.median(total)), "median_pct_mt": round(float(np.median(pct_mt)), 2)}
    keep = (ngenes >= min_genes) & (pct_mt < max_mt)
    if max_genes:
        keep &= ngenes < max_genes
    x, cells = x[keep], np.array(c.cells)[keep]
    if x.shape[0] > MAX_CELLS:
        raise ScError(f"{x.shape[0]:,} cells pass QC; this server handles up to {MAX_CELLS:,}. Subsample first.")
    if x.shape[0] < 50:
        raise ScError(f"Only {x.shape[0]} cells pass QC. Relax the filters.")
    gk = np.asarray((x > 0).sum(0)).ravel() >= min_cells
    x, genes = x[:, gk], genes[gk]
    tot = np.asarray(x.sum(1)).ravel()
    log_x = sparse.diags(1e4 / tot) @ x
    log_x = log_x.tocsr()
    log_x.data = np.log1p(log_x.data)
    hv = _hvg_seurat(log_x, min(n_hvg, x.shape[1] - 1))
    h = log_x[:, hv].toarray()
    h = (h - h.mean(0)) / np.maximum(h.std(0, ddof=1), 1e-8)
    h = np.clip(h, -10, 10)
    ncomp = min(50, h.shape[0] - 1, h.shape[1] - 1)
    pca = PCA(n_components=ncomp, svd_solver="arpack", random_state=0)
    pcs = pca.fit_transform(h)
    use = pcs[:, :min(n_pcs, ncomp)]
    labels = _snn_leiden(use, 15, resolution)
    emb = TSNE(n_components=2, perplexity=30, init="pca", random_state=0, learning_rate="auto").fit_transform(use)
    markers = _wilcoxon_markers(log_x, genes.tolist(), labels)
    pred = predict_pbmc(log_x, genes.tolist()) if predict else None
    df = pd.DataFrame({"cell": cells, "cluster": labels.astype(str), "tsne1": emb[:, 0].round(3), "tsne2": emb[:, 1].round(3),
                       "n_genes": ngenes[keep].astype(int), "total_counts": total[keep].astype(int), "pct_mt": pct_mt[keep].round(2)})
    if pred:
        df["predicted_type"] = pred["labels"]
        df["prediction_confidence"] = np.round(pred["confidence"], 3)
    clusters = []
    for cl, n in pd.Series(labels).value_counts().sort_index().items():
        row = {"cluster": str(cl), "cells": int(n), "top_markers": [m["gene"] for m in markers if m["cluster"] == str(cl)][:5]}
        if pred:
            vc = df.loc[df.cluster == str(cl), "predicted_type"].value_counts()
            row["predicted_type"], row["agreement"] = str(vc.index[0]), round(float(vc.iloc[0] / n), 3)
        clusters.append(row)
    return {
        "before": before, "after": {"cells": int(x.shape[0]), "genes": int(x.shape[1])}, "hvg": int(len(hv)),
        "pca_variance_ratio": [round(float(v), 4) for v in pca.explained_variance_ratio_[:20]], "n_clusters": int(len(clusters)),
        "clusters": clusters, "markers": markers, "cells": {k: df[k].tolist() for k in df.columns}, "cells_shown": int(len(df)),
        "csv": df.to_csv(index=False), "embedding": "t-SNE",
        "params": {"min_genes": min_genes, "min_cells": min_cells, "max_pct_mt": max_mt, "max_genes": max_genes, "n_hvg": n_hvg, "n_pcs": n_pcs, "resolution": resolution},
        "prediction_model": pred["model"] if pred else None, "prediction_genes_used": pred["genes_used"] if pred else None,
        "prediction_metrics": pred["metrics"] if pred else None,
        "software": "BioNexus (NumPy/SciPy/scikit-learn, leidenalg): Seurat/Scanpy-equivalent workflow",
    }
