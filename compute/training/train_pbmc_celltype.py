"""Train the BioNexus PBMC cell-type classifier (an expression → cell type model).

Training data: 10x Genomics PBMC 3k (2,638 cells) with the cell-type labels from the Seurat/Scanpy
clustering tutorial (scanpy.datasets.pbmc3k_processed). Features: log-normalised expression
(10,000 counts per cell, log1p) of 1,500 highly variable genes plus canonical immune markers.
Model: multinomial logistic regression (scikit-learn), class-balanced.

Evaluation:
  * 5-fold stratified cross-validation on PBMC 3k
  * external check on PBMC 68k (reduced, 700 cells; Zheng et al. 2017) using its reference-correlation
    "bulk_labels" mapped to the same 8 types, with a model restricted to the genes both datasets share.
Usage: python training/train_pbmc_celltype.py  (writes models/pbmc_celltype.joblib and models/pbmc_celltype_metrics.json)
"""
import json
import os

import joblib
import numpy as np
import scanpy as sc
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, classification_report, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "models")
sc.settings.datasetdir = os.environ.get("BNX_DATA", "/tmp/sc/data")
MARKERS = ["CD3D", "CD3E", "IL7R", "CCR7", "S100A4", "CD8A", "CD8B", "GZMK", "MS4A1", "CD79A", "CD79B", "CD14", "LYZ", "S100A8", "S100A9",
           "FCGR3A", "MS4A7", "NKG7", "GNLY", "GZMB", "PRF1", "FCER1A", "CST3", "CLEC10A", "PPBP", "PF4", "HLA-DRA", "CD74"]
MAP68 = {"CD14+ Monocyte": "CD14+ Monocytes", "CD19+ B": "B cells", "CD4+/CD25 T Reg": "CD4 T cells", "CD4+/CD45RO+ Memory": "CD4 T cells",
         "CD4+/CD45RA+/CD25- Naive T": "CD4 T cells", "CD8+ Cytotoxic T": "CD8 T cells", "CD8+/CD45RA+ Naive Cytotoxic": "CD8 T cells",
         "CD56+ NK": "NK cells", "Dendritic": "Dendritic cells"}


def lognorm(a):
    a = a.copy()
    sc.pp.normalize_total(a, target_sum=1e4)
    sc.pp.log1p(a)
    return a


def model():
    return make_pipeline(StandardScaler(), LogisticRegression(C=0.1, max_iter=3000, class_weight="balanced"))


def main():
    raw = sc.datasets.pbmc3k()
    raw.var_names_make_unique()
    proc = sc.datasets.pbmc3k_processed()
    raw = raw[proc.obs_names].copy()
    y = np.asarray(proc.obs["louvain"].astype(str).tolist(), dtype=object)
    sc.pp.filter_genes(raw, min_cells=3)
    hv = raw.copy()
    sc.pp.highly_variable_genes(hv, n_top_genes=1500, flavor="seurat_v3")
    genes = sorted(set(hv.var_names[hv.var.highly_variable]) | {g for g in MARKERS if g in raw.var_names})
    x = lognorm(raw)[:, genes].X
    x = x.toarray() if hasattr(x, "toarray") else np.asarray(x)

    cv = StratifiedKFold(5, shuffle=True, random_state=0)
    pred = cross_val_predict(model(), x, y, cv=cv)
    metrics = {"training_cells": int(len(y)), "genes": len(genes), "classes": sorted(set(y)),
               "cv5_accuracy": round(accuracy_score(y, pred), 4), "cv5_balanced_accuracy": round(balanced_accuracy_score(y, pred), 4),
               "cv5_macro_f1": round(f1_score(y, pred, average="macro"), 4),
               "cv5_report": classification_report(y, pred, output_dict=True, zero_division=0)}

    # External check on PBMC 68k (reduced) using shared genes only.
    p68 = sc.datasets.pbmc68k_reduced()
    keep = p68.obs["bulk_labels"].isin(MAP68)
    p68 = p68[keep].copy()
    y68 = np.asarray(p68.obs["bulk_labels"].astype(str).map(MAP68).tolist(), dtype=object)
    c68 = p68.copy()
    c68.X = p68.layers["counts"]
    shared = sorted(set(c68.var_names) & set(raw.var_names))
    x3 = lognorm(raw)[:, shared].X
    x3 = x3.toarray() if hasattr(x3, "toarray") else np.asarray(x3)
    # normalise 68k on its own (already-filtered) genes, as a user upload would be
    x68 = lognorm(c68)[:, shared].X
    x68 = x68.toarray() if hasattr(x68, "toarray") else np.asarray(x68)
    m_ext = model().fit(x3, y)
    p_ext = m_ext.predict(x68)
    metrics["external_pbmc68k"] = {"cells": int(len(y68)), "shared_genes": len(shared), "accuracy": round(accuracy_score(y68, p_ext), 4),
                                   "balanced_accuracy": round(balanced_accuracy_score(y68, p_ext), 4),
                                   "note": "PBMC 68k bulk_labels come from correlation with FACS-sorted reference profiles (Zheng et al. 2017), not ground truth."}

    final = model().fit(x, y)
    os.makedirs(OUT, exist_ok=True)
    joblib.dump({"genes": genes, "model": final, "classes": list(final.classes_), "version": "pbmc-celltype-1.0"},
                os.path.join(OUT, "pbmc_celltype.joblib"), compress=3)
    json.dump(metrics, open(os.path.join(OUT, "pbmc_celltype_metrics.json"), "w"), indent=1)
    print(json.dumps({k: v for k, v in metrics.items() if k != "cv5_report"}, indent=1))


if __name__ == "__main__":
    main()
