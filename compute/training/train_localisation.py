"""Train the BioNexus protein subcellular-localisation model (ESM-2 embeddings → logistic regression).

Data: reviewed human UniProtKB/Swiss-Prot entries (CC BY 4.0) whose curated subcellular location names
exactly one of 7 compartments: nucleus, cytoplasm, cell membrane, secreted, mitochondrion, endoplasmic
reticulum, Golgi apparatus. Features: mean-pooled ESM-2 (35M) embeddings of the first 1,022 residues.
Evaluation is homology-aware: proteins are grouped by their UniProt protein family, and whole families
are held out (GroupKFold, 5 folds), so test proteins have no family members in training.
Usage: python training/train_localisation.py /tmp/loc
"""
import json
import os
import sys
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, classification_report, f1_score
from sklearn.model_selection import GroupKFold, cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

OUT = os.path.join(os.path.dirname(__file__), "..", "models")
KEEP = ["Nucleus", "Cytoplasm", "Cell membrane", "Secreted", "Mitochondrion", "Endoplasmic reticulum", "Golgi apparatus"]


def main(d):
    df = pd.read_csv(f"{d}/loc_single.tsv", sep="\t")
    df = df[df.label.isin(KEEP)].reset_index(drop=True)
    fam = pd.read_csv(f"{d}/fam.tsv", sep="\t").set_index("Entry")["Protein families"]
    groups = np.asarray(df.Entry.map(fam).fillna(df.Entry).astype(str).tolist(), dtype=object)  # no family → its own group
    # Embeddings from the same int8 ONNX ESM-2 (35M) model the website runs in the browser.
    cache = f"{d}/emb_esm2_35M_onnx_int8.npy"
    if os.path.exists(cache):
        x = np.load(cache)
    else:
        import onnxruntime as ort
        vocab = json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "public", "models", "esm2_vocab.json")))
        sess = ort.InferenceSession(os.path.join(os.path.dirname(__file__), "..", "..", "public", "models", "esm2_35M_embed_int8.onnx"))
        t = time.time()
        x = np.zeros((len(df), 480), dtype=np.float32)
        for i, s in enumerate(df.Sequence):
            ids = np.array([[0] + [vocab.get(c, 3) for c in s[:1022]] + [2]], dtype=np.int64)
            x[i] = sess.run(["hidden"], {"input_ids": ids})[0][0, 1:-1].mean(0)
            if i % 1000 == 0:
                print(f"embedded {i}/{len(df)} ({time.time() - t:.0f}s)", flush=True)
        np.save(cache, x)
    y = np.asarray(df.label.astype(str).tolist(), dtype=object)

    def model():
        return make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=4000, class_weight="balanced"))

    pred = cross_val_predict(model(), x, y, groups=groups, cv=GroupKFold(5))
    rep = classification_report(y, pred, output_dict=True, zero_division=0)
    metrics = {"proteins": int(len(y)), "families_or_singletons": int(len(set(groups))), "classes": KEEP,
               "class_counts": df.label.value_counts().to_dict(), "embedding": "ESM-2 35M (facebook/esm2_t12_35M_UR50D), int8 ONNX, mean of final-layer residue states",
               "cv": "GroupKFold(5) by UniProt protein family", "accuracy": round(accuracy_score(y, pred), 4),
               "balanced_accuracy": round(balanced_accuracy_score(y, pred), 4), "macro_f1": round(f1_score(y, pred, average="macro"), 4),
               "per_class_f1": {k: round(v["f1-score"], 3) for k, v in rep.items() if k in KEEP}}
    final = model().fit(x, y)
    os.makedirs(OUT, exist_ok=True)
    joblib.dump({"model": final, "classes": list(final.classes_), "embedding_model": "facebook/esm2_t12_35M_UR50D", "version": "loc-1.0"},
                os.path.join(OUT, "protein_localisation.joblib"), compress=3)
    json.dump(metrics, open(os.path.join(OUT, "protein_localisation_metrics.json"), "w"), indent=1)
    print(json.dumps(metrics, indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
