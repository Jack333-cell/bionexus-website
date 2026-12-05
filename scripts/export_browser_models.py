"""Export BioNexus model heads and model cards for in-browser use (public/models/)."""
import json
import os
import sys

import joblib
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), "..")
M, OUT = os.path.join(ROOT, "compute", "models"), os.path.join(ROOT, "public", "models")
cards = []
for task, title in (("promoter", "Promoter detector (human, 251 bp)"), ("coding", "Coding vs intergenic DNA (200 bp)")):
    m = json.load(open(os.path.join(M, f"dna_{task}.json")))
    cards.append({"id": f"dna_{task}", "title": title, "type": f"Convolutional neural network ({m['parameters']:,} parameters)", "data": m["dataset"],
                  "metrics": {k: m[k] for k in ("test_accuracy", "test_auroc", "test_mcc", "test_macro_f1") if k in m},
                  "evaluation": f"official test split ({m['test']:,} sequences; trained on {m['train']:,})", "classes": m["classes"]})
if os.path.exists(os.path.join(M, "protein_localisation.joblib")):
    b = joblib.load(os.path.join(M, "protein_localisation.joblib"))
    met = json.load(open(os.path.join(M, "protein_localisation_metrics.json")))
    sc, lr = b["model"].steps[0][1], b["model"].steps[1][1]
    json.dump({"classes": list(lr.classes_), "mean": np.round(sc.mean_, 6).tolist(), "scale": np.round(sc.scale_, 6).tolist(),
               "coef": np.round(lr.coef_, 6).tolist(), "intercept": np.round(lr.intercept_, 6).tolist(),
               "metrics": {k: met[k] for k in ("accuracy", "balanced_accuracy", "macro_f1", "cv")}}, open(os.path.join(OUT, "protein_localisation.json"), "w"))
    cards.append({"id": "protein_localisation", "title": "Protein subcellular localisation (7 compartments)", "type": "ESM-2 35M embeddings + logistic regression",
                  "data": f"UniProtKB/Swiss-Prot human, {met['proteins']:,} proteins", "metrics": {k: met[k] for k in ("accuracy", "balanced_accuracy", "macro_f1")},
                  "evaluation": met["cv"], "classes": met["classes"], "per_class_f1": met["per_class_f1"]})
p = json.load(open(os.path.join(M, "pbmc_celltype_metrics.json")))
cards.append({"id": "pbmc_celltype", "title": "PBMC cell-type predictor (single-cell expression)", "type": "Logistic regression on log-normalised expression (1,507 genes)",
              "data": f"10x PBMC 3k, {p['training_cells']:,} labelled cells",
              "metrics": {"cv5_accuracy": p["cv5_accuracy"], "cv5_macro_f1": p["cv5_macro_f1"], "independent_pbmc68k_accuracy": p["external_pbmc68k"]["accuracy"]},
              "evaluation": "5-fold cross-validation + an independent dataset (PBMC 68k)", "classes": p["classes"], "note": p["external_pbmc68k"]["note"]})
json.dump(cards, open(os.path.join(OUT, "model_cards.json"), "w"), indent=1)
print(len(cards), "cards")
