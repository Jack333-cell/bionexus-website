"""Train BioNexus DNA classifiers on Genomic Benchmarks (Grešová et al. 2023, BMC Genomic Data; CC BY 4.0).

Tasks (official train/test splits from Zenodo record 16605299):
  promoter   human_nontata_promoters      (251 bp; promoter vs non-promoter)
  coding     demo_coding_vs_intergenomic_seqs (200 bp; coding vs intergenomic)
  regulatory human_ensembl_regulatory     (enhancer / promoter / open chromatin; ≤ 512 bp used)
10 % of the training split is held out for early stopping; metrics are reported on the untouched test split.
Usage: python training/train_dna_cnn.py promoter /tmp/gbdata
"""
import json
import os
import sys
import time

import numpy as np
import pandas as pd
import torch
from safetensors.torch import save_file
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score, matthews_corrcoef

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from bnx.dna_cnn import DnaCnn, one_hot, revcomp  # noqa: E402

TASKS = {
    "promoter": ("human_nontata_promoters", 251, {0: "non-promoter", 1: "promoter"}, None),
    "coding": ("demo_coding_vs_intergenomic_seqs", 200, None, None),
    "regulatory": ("human_ensembl_regulatory", 512, None, 90000),
}
OUT = os.path.join(os.path.dirname(__file__), "..", "models")
torch.set_num_threads(2)


def load(path, labels, cap, seed=0):
    d = pd.read_csv(path)
    if labels:
        d["label"] = d["label"].map(labels)
    if cap and len(d) > cap:
        d = d.sample(cap, random_state=seed)
    return d


def main(task, data_dir):
    name, length, labels, cap = TASKS[task]
    tr = load(f"{data_dir}/{name}_train.csv.gz", labels, cap)
    te = load(f"{data_dir}/{name}_test.csv.gz", labels, None)
    classes = sorted(tr.label.unique())
    ci = {c: i for i, c in enumerate(classes)}
    rng = np.random.default_rng(0)
    idx = rng.permutation(len(tr))
    nval = len(tr) // 10
    va, tr = tr.iloc[idx[:nval]], tr.iloc[idx[nval:]]
    xtr, ytr = one_hot(tr.sequence.tolist(), length), torch.tensor(tr.label.map(ci).values)
    xva, yva = one_hot(va.sequence.tolist(), length), torch.tensor(va.label.map(ci).values)
    xte, yte = one_hot(te.sequence.tolist(), length), te.label.map(ci).values
    torch.manual_seed(0)
    net = DnaCnn(len(classes))
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-2)
    loss_fn = torch.nn.CrossEntropyLoss()
    best, best_state, patience = 0.0, None, 0
    for epoch in range(25):
        net.train()
        perm = torch.randperm(len(xtr))
        t0 = time.time()
        for i in range(0, len(perm), 128):
            b = perm[i:i + 128]
            xb = xtr[b]
            flip = torch.rand(len(b)) < 0.5  # reverse-complement augmentation
            xb[flip] = revcomp(xb[flip])
            opt.zero_grad()
            loss = loss_fn(net(xb), ytr[b])
            loss.backward()
            opt.step()
        net.eval()
        with torch.no_grad():
            acc = (torch.cat([net(xva[i:i + 1024]) for i in range(0, len(xva), 1024)]).argmax(1) == yva).float().mean().item()
        print(f"{task} epoch {epoch + 1} val_acc {acc:.4f} ({time.time() - t0:.0f}s)", flush=True)
        if acc > best + 1e-4:
            best, best_state, patience = acc, {k: v.clone() for k, v in net.state_dict().items()}, 0
        else:
            patience += 1
            if patience >= 4:
                break
    net.load_state_dict(best_state)
    net.eval()
    with torch.no_grad():
        p = torch.cat([(torch.softmax(net(xte[i:i + 1024]), 1) + torch.softmax(net(revcomp(xte[i:i + 1024])), 1)) / 2
                       for i in range(0, len(xte), 1024)]).numpy()
    pred = p.argmax(1)
    m = {"task": task, "dataset": f"Genomic Benchmarks: {name}", "length": length, "classes": classes,
         "train": int(len(tr)), "validation": int(len(va)), "test": int(len(te)),
         "test_accuracy": round(accuracy_score(yte, pred), 4), "test_macro_f1": round(f1_score(yte, pred, average="macro"), 4),
         "test_mcc": round(matthews_corrcoef(yte, pred), 4),
         "parameters": int(sum(x.numel() for x in net.parameters()))}
    if len(classes) == 2:
        m["test_auroc"] = round(roc_auc_score(yte, p[:, 1]), 4)
    os.makedirs(OUT, exist_ok=True)
    save_file(net.state_dict(), os.path.join(OUT, f"dna_{task}.safetensors"))
    json.dump(m, open(os.path.join(OUT, f"dna_{task}.json"), "w"), indent=1)
    print(json.dumps(m, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
