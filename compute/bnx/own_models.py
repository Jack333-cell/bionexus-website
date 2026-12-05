"""BioNexus's own trained models: loading, prediction and their published evaluation metrics."""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache

import numpy as np

MODELS = os.path.join(os.path.dirname(__file__), "..", "models")


class ModelError(ValueError):
    pass


def _metrics(name: str) -> dict:
    p = os.path.join(MODELS, name)
    return json.load(open(p)) if os.path.exists(p) else {}


def catalogue() -> list[dict]:
    out = []
    for task, title in (("promoter", "Promoter detector (human, 251 bp)"), ("coding", "Coding vs intergenic DNA (200 bp)")):
        m = _metrics(f"dna_{task}.json")
        if m:
            out.append({"id": f"dna_{task}", "title": title, "type": "DNA classifier (CNN)", "data": m.get("dataset"),
                        "metrics": {k: m[k] for k in ("test_accuracy", "test_auroc", "test_mcc", "test_macro_f1") if k in m},
                        "train": m.get("train"), "test": m.get("test"), "classes": m.get("classes")})
    m = _metrics("protein_localisation_metrics.json")
    if m:
        out.append({"id": "protein_localisation", "title": "Protein subcellular localisation (7 compartments)", "type": "ESM-2 embeddings + logistic regression",
                    "data": f"UniProtKB/Swiss-Prot human, {m.get('proteins')} proteins", "metrics": {k: m[k] for k in ("accuracy", "balanced_accuracy", "macro_f1")},
                    "evaluation": m.get("cv"), "classes": m.get("classes"), "per_class_f1": m.get("per_class_f1")})
    m = _metrics("pbmc_celltype_metrics.json")
    if m:
        out.append({"id": "pbmc_celltype", "title": "PBMC cell-type predictor (single-cell expression)", "type": "Logistic regression on log-normalised expression",
                    "data": f"10x PBMC 3k, {m.get('training_cells')} labelled cells", "metrics": {"cv5_accuracy": m.get("cv5_accuracy"), "cv5_macro_f1": m.get("cv5_macro_f1"),
                    "external_pbmc68k_accuracy": (m.get("external_pbmc68k") or {}).get("accuracy")}, "classes": m.get("classes"),
                    "note": (m.get("external_pbmc68k") or {}).get("note")})
    return out


# ---------------------------------------------------------------- DNA
@lru_cache(maxsize=4)
def _dna(task: str):
    from .dna_cnn import DnaClassifier
    if not os.path.exists(os.path.join(MODELS, f"dna_{task}.safetensors")):
        raise ModelError(f"Unknown DNA model '{task}'.")
    return DnaClassifier(f"dna_{task}")


def predict_dna(seq: str, task: str, step: int = 25) -> dict:
    s = re.sub(r"^>.*$", "", seq.strip(), flags=re.M)
    s = re.sub(r"[\s\d]", "", s).upper().replace("U", "T")
    if len(s) < 50:
        raise ModelError("Paste at least 50 bases of DNA.")
    if re.search(r"[^ACGTN]", s):
        raise ModelError("Only A, C, G, T and N are allowed.")
    if len(s) > 100_000:
        raise ModelError("Up to 100,000 bases per scan.")
    clf = _dna(task)
    windows = clf.scan(s, step=max(5, min(step, 250)))
    pos_class = clf.classes[-1] if task == "promoter" else clf.classes[0]
    best = max(windows, key=lambda w: w[pos_class])
    return {"task": task, "classes": clf.classes, "window": clf.length, "length": len(s), "windows": windows,
            "best_window": best, "positive_class": pos_class, "metrics": {k: clf.meta[k] for k in ("test_accuracy", "test_auroc", "test_mcc") if k in clf.meta},
            "model": f"BioNexus DNA CNN ({clf.meta.get('dataset')})"}


# ---------------------------------------------------------------- protein localisation
@lru_cache(maxsize=1)
def _loc():
    import joblib
    p = os.path.join(MODELS, "protein_localisation.joblib")
    if not os.path.exists(p):
        raise ModelError("The localisation model isn't installed.")
    return joblib.load(p)


def predict_localisation(seq: str) -> dict:
    from . import esm
    try:
        s = esm.clean(seq)
    except esm.EsmError as e:
        raise ModelError(str(e)) from e
    bundle = _loc()
    x = esm.embed([s], bundle["embedding_model"])
    p = bundle["model"].predict_proba(x)[0]
    order = np.argsort(-p)
    return {"length": len(s), "predictions": [{"compartment": bundle["classes"][i], "probability": round(float(p[i]), 4)} for i in order],
            "model": f"BioNexus localisation {bundle['version']} (ESM-2 35M embeddings + logistic regression)",
            "metrics": {k: v for k, v in _metrics("protein_localisation_metrics.json").items() if k in ("accuracy", "balanced_accuracy", "macro_f1", "cv")}}


# ---------------------------------------------------------------- PBMC cell types
@lru_cache(maxsize=1)
def _pbmc():
    import joblib
    return joblib.load(os.path.join(MODELS, "pbmc_celltype.joblib"))


def predict_pbmc_types(lognorm_adata) -> dict:
    b = _pbmc()
    genes = b["genes"]
    present = [g in lognorm_adata.var_names for g in genes]
    used = int(sum(present))
    x = np.zeros((lognorm_adata.n_obs, len(genes)), dtype=np.float32)
    if used:
        sub = lognorm_adata[:, [g for g, ok in zip(genes, present) if ok]].X
        sub = sub.toarray() if hasattr(sub, "toarray") else np.asarray(sub)
        x[:, np.where(present)[0]] = sub
    p = b["model"].predict_proba(x)
    return {"labels": np.array(b["classes"])[p.argmax(1)].tolist(), "confidence": p.max(1), "genes_used": f"{used}/{len(genes)}",
            "model": f"BioNexus {b['version']} (trained on 10x PBMC 3k; for human PBMC data)"}
