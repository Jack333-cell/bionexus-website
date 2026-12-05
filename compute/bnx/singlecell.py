"""Single-cell RNA-seq workflow with Scanpy (the standard Seurat/Scanpy clustering tutorial steps).

QC → filter → normalise (10,000 counts/cell) → log1p → 2,000 highly variable genes (Seurat v3 method on
counts) → scale → PCA → kNN graph → UMAP → Leiden clusters → Wilcoxon marker genes. Optional cell-type
prediction with the BioNexus PBMC cell-type model (see own_models.py).
"""
from __future__ import annotations

import gzip
import io
import os
import tarfile
import tempfile
import zipfile

import numpy as np
import pandas as pd
import scanpy as sc
from anndata import AnnData

MAX_CELLS = 30_000
DATA = os.environ.get("BNX_DATA", os.path.join(os.path.dirname(__file__), "..", "data"))
sc.settings.datasetdir = DATA
sc.settings.n_jobs = 2


class ScError(ValueError):
    pass


def load_example() -> AnnData:
    a = sc.datasets.pbmc3k()
    a.var_names_make_unique()
    return a


def read_upload(name: str, raw: bytes) -> AnnData:
    """Read .h5ad, 10x .h5, a zip/tar of a 10x mtx folder, or a CSV/TSV (genes × cells or cells × genes)."""
    low = name.lower()
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, os.path.basename(low) or "upload")
        with open(path, "wb") as f:
            f.write(raw)
        try:
            if low.endswith(".h5ad"):
                a = sc.read_h5ad(path)
            elif low.endswith(".h5"):
                a = sc.read_10x_h5(path)
            elif low.endswith((".zip", ".tar.gz", ".tgz", ".tar")):
                out = os.path.join(d, "x")
                if low.endswith(".zip"):
                    zipfile.ZipFile(path).extractall(out)
                else:
                    tarfile.open(path).extractall(out, filter="data")
                mtx_dir = None
                for root, _, files in os.walk(out):
                    if any(f.startswith("matrix.mtx") for f in files):
                        mtx_dir = root
                        break
                if not mtx_dir:
                    raise ScError("No matrix.mtx(.gz) found in the archive. Zip the 10x 'filtered_feature_bc_matrix' folder.")
                a = sc.read_10x_mtx(mtx_dir, var_names="gene_symbols", cache=False)
            elif low.endswith((".csv", ".tsv", ".txt", ".csv.gz", ".tsv.gz", ".txt.gz")):
                txt = gzip.decompress(raw) if low.endswith(".gz") else raw
                sep = "," if ".csv" in low else "\t"
                df = pd.read_csv(io.BytesIO(txt), sep=sep, index_col=0)
                # Genes usually outnumber cells in rows; transpose a genes × cells table.
                a = AnnData(df.T.values.astype(np.float32), obs=pd.DataFrame(index=df.columns.astype(str)), var=pd.DataFrame(index=df.index.astype(str))) \
                    if df.shape[0] > df.shape[1] else AnnData(df.values.astype(np.float32), obs=pd.DataFrame(index=df.index.astype(str)), var=pd.DataFrame(index=df.columns.astype(str)))
            else:
                raise ScError("Upload .h5ad, a 10x .h5, a zipped 10x matrix folder, or a CSV/TSV count table.")
        except ScError:
            raise
        except Exception as e:  # noqa: BLE001
            raise ScError(f"Couldn't read that file ({type(e).__name__}). Check the format.") from e
    a.var_names_make_unique()
    if a.n_obs > MAX_CELLS:
        raise ScError(f"{a.n_obs:,} cells — the free server handles up to {MAX_CELLS:,}. Subsample first (sc.pp.sample).")
    if a.n_obs < 50:
        raise ScError("At least 50 cells are needed.")
    return a


def run(a: AnnData, min_genes: int = 200, min_cells: int = 3, max_mt: float = 20.0, max_genes: int | None = None,
        n_hvg: int = 2000, n_pcs: int = 30, resolution: float = 0.8, predict=None, progress=lambda s: None) -> dict:
    a = a.copy()
    if hasattr(a.X, "toarray") is False and np.issubdtype(np.asarray(a.X).dtype, np.floating) and np.asarray(a.X).max() < 30:
        # Looks log-normalised already; the workflow needs raw counts.
        if not np.allclose(np.asarray(a.X)[:50], np.round(np.asarray(a.X)[:50])):
            raise ScError("This matrix looks normalised. Upload raw UMI counts.")
    a.var["mt"] = a.var_names.str.upper().str.startswith("MT-")
    sc.pp.calculate_qc_metrics(a, qc_vars=["mt"], percent_top=None, log1p=False, inplace=True)
    before = {"cells": int(a.n_obs), "genes": int(a.n_vars), "median_genes": float(np.median(a.obs.n_genes_by_counts)),
              "median_counts": float(np.median(a.obs.total_counts)), "median_pct_mt": round(float(np.median(a.obs.pct_counts_mt)), 2)}
    rng = np.random.default_rng(0)
    qc_sample = a.obs.iloc[rng.choice(a.n_obs, min(a.n_obs, 3000), replace=False)][["n_genes_by_counts", "total_counts", "pct_counts_mt"]]
    progress("Filtering cells and genes")
    sc.pp.filter_cells(a, min_genes=min_genes)
    sc.pp.filter_genes(a, min_cells=min_cells)
    a = a[a.obs.pct_counts_mt < max_mt].copy()
    if max_genes:
        a = a[a.obs.n_genes_by_counts < max_genes].copy()
    if a.n_obs < 50:
        raise ScError(f"Only {a.n_obs} cells pass QC. Relax the filters (e.g. raise the mitochondrial % limit).")
    a.layers["counts"] = a.X.copy()
    progress("Normalising and finding variable genes")
    sc.pp.normalize_total(a, target_sum=1e4)
    sc.pp.log1p(a)
    a.raw = a
    sc.pp.highly_variable_genes(a, n_top_genes=min(n_hvg, a.n_vars - 1), flavor="seurat_v3", layer="counts")
    lognorm = a.copy()
    a = a[:, a.var.highly_variable].copy()
    sc.pp.scale(a, max_value=10)
    progress("PCA, neighbours and UMAP")
    sc.tl.pca(a, n_comps=min(50, a.n_obs - 1, a.n_vars - 1), random_state=0)
    sc.pp.neighbors(a, n_neighbors=15, n_pcs=min(n_pcs, a.obsm["X_pca"].shape[1]), random_state=0)
    sc.tl.umap(a, random_state=0)
    progress("Leiden clustering")
    sc.tl.leiden(a, resolution=resolution, flavor="igraph", n_iterations=2, directed=False, random_state=0)
    progress("Marker genes (Wilcoxon)")
    sc.tl.rank_genes_groups(a, "leiden", method="wilcoxon", use_raw=True)
    markers = []
    rg = a.uns["rank_genes_groups"]
    for cl in a.obs["leiden"].cat.categories:
        for i in range(10):
            markers.append({"cluster": cl, "gene": str(rg["names"][cl][i]), "score": round(float(rg["scores"][cl][i]), 3),
                            "log2fc": round(float(rg["logfoldchanges"][cl][i]), 3), "padj": float(f"{rg['pvals_adj'][cl][i]:.3g}")})
    pred = None
    if predict is not None:
        progress("Predicting cell types")
        pred = predict(lognorm)
    var_ratio = a.uns["pca"]["variance_ratio"][:20]
    n = a.n_obs
    show = np.sort(rng.choice(n, min(n, 12_000), replace=False))
    cells = pd.DataFrame({"cell": a.obs_names, "cluster": a.obs["leiden"].astype(str), "umap1": a.obsm["X_umap"][:, 0].round(3),
                          "umap2": a.obsm["X_umap"][:, 1].round(3), "n_genes": a.obs.n_genes_by_counts.astype(int),
                          "total_counts": a.obs.total_counts.astype(int), "pct_mt": a.obs.pct_counts_mt.round(2)})
    if pred is not None:
        cells["predicted_type"] = pred["labels"]
        cells["prediction_confidence"] = np.round(pred["confidence"], 3)
    sizes = cells.cluster.value_counts().sort_index(key=lambda s: s.astype(int))
    summary = []
    for cl, cnt in sizes.items():
        row = {"cluster": cl, "cells": int(cnt), "top_markers": [m["gene"] for m in markers if m["cluster"] == cl][:5]}
        if pred is not None:
            vc = cells.loc[cells.cluster == cl, "predicted_type"].value_counts()
            row["predicted_type"], row["agreement"] = str(vc.index[0]), round(float(vc.iloc[0] / cnt), 3)
        summary.append(row)
    return {
        "before": before, "after": {"cells": int(n), "genes": int(lognorm.n_vars)}, "hvg": int(a.n_vars),
        "pca_variance_ratio": [round(float(v), 4) for v in var_ratio], "n_clusters": int(len(sizes)), "clusters": summary,
        "markers": markers, "cells": cells.iloc[show].to_dict(orient="list"), "cells_shown": int(len(show)),
        "qc_sample": qc_sample.round(2).to_dict(orient="list"), "csv": cells.to_csv(index=False),
        "params": {"min_genes": min_genes, "min_cells": min_cells, "max_pct_mt": max_mt, "max_genes": max_genes, "n_hvg": n_hvg,
                   "n_pcs": n_pcs, "resolution": resolution},
        "prediction_model": pred["model"] if pred else None, "prediction_genes_used": pred["genes_used"] if pred else None,
        "software": f"Scanpy {sc.__version__} (Wolf et al. 2018), Leiden (igraph), UMAP",
    }
