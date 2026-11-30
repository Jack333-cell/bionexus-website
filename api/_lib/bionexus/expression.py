"""Two-group differential expression on a gene × sample table (NumPy + SciPy).

Method (stated to the user on every result):
  * counts  -> counts per million (CPM) -> log2(CPM + 1)
  * log     -> values used as given (already log-scale, e.g. log2 microarray/TPM)
  * linear  -> log2(value + 1)
  * per gene: group means, log2 fold change (treatment − control), Welch's t-test,
    Benjamini–Hochberg FDR across all tested genes.
For RNA-seq raw counts, DESeq2/edgeR/limma-voom model counts properly and are the
publication standard; this test is a fast, transparent screen.
"""
from __future__ import annotations

import csv
import io
import math

import numpy as np
import scipy
from scipy import stats

MAX_GENES = 40_000
MAX_SAMPLES = 200


class ExpressionError(ValueError):
    pass


def read_table(text: str) -> tuple[list[str], list[str], np.ndarray]:
    """CSV/TSV/TXT with a header row; first column = gene IDs, remaining columns = numeric samples."""
    text = (text or "").strip().lstrip("﻿")
    if not text:
        raise ExpressionError("The table is empty.")
    first = text.split("\n", 1)[0]
    delim = "\t" if first.count("\t") >= max(first.count(","), first.count(";")) and "\t" in first else (
        ";" if first.count(";") > first.count(",") else ",")
    rows = [r for r in csv.reader(io.StringIO(text), delimiter=delim) if r and any(c.strip() for c in r)]
    if len(rows) < 3:
        raise ExpressionError("The table needs a header row and at least two genes.")
    header = [h.strip() for h in rows[0]]
    if len(header) < 5:
        raise ExpressionError("Need a gene column plus at least 4 sample columns (2 per group).")
    samples = header[1:]
    if len(samples) > MAX_SAMPLES:
        raise ExpressionError(f"At most {MAX_SAMPLES} samples are supported.")
    genes, values, skipped = [], [], 0
    for r in rows[1:]:
        if len(r) < len(header):
            skipped += 1
            continue
        try:
            vals = [float(x) if x.strip() not in ("", "NA", "NaN", "nan", "null") else math.nan for x in r[1:len(header)]]
        except ValueError:
            skipped += 1
            continue
        genes.append(r[0].strip())
        values.append(vals)
    if len(genes) < 2:
        raise ExpressionError("Couldn't read numeric values. Check the first column holds gene IDs and the rest are numbers.")
    if len(genes) > MAX_GENES:
        raise ExpressionError(f"At most {MAX_GENES:,} genes are supported.")
    return genes, samples, np.array(values, dtype=float)


def detect_type(m: np.ndarray) -> str:
    finite = m[np.isfinite(m)]
    if finite.size and (finite < 0).any():
        return "log"
    if finite.size and np.allclose(finite, np.round(finite)) and finite.max() > 100:
        return "counts"
    if finite.size and finite.max() <= 25:
        return "log"
    return "linear"


def transform(m: np.ndarray, data_type: str) -> np.ndarray:
    if data_type == "counts":
        if (m[np.isfinite(m)] < 0).any():
            raise ExpressionError("Counts can't be negative. Choose 'log-scale values' instead.")
        lib = np.nansum(m, axis=0)
        lib[lib == 0] = 1
        return np.log2(m / lib * 1e6 + 1)
    if data_type == "linear":
        if (m[np.isfinite(m)] < 0).any():
            raise ExpressionError("Linear values can't be negative. Choose 'log-scale values' instead.")
        return np.log2(m + 1)
    return m


def analyse(text: str, control: list[str], treatment: list[str], data_type: str = "auto",
            fc_cut: float = 1.0, fdr_cut: float = 0.05, min_mean: float = 0.0, method: str = "welch") -> dict:
    genes, samples, raw = read_table(text)
    return analyse_matrix(genes, samples, raw, control, treatment, data_type, fc_cut, fdr_cut, min_mean, method)


def _check_groups(samples: list[str], control: list[str], treatment: list[str]) -> None:
    for name, grp in (("control", control), ("treatment", treatment)):
        missing = [s for s in grp if s not in samples]
        if missing:
            raise ExpressionError(f"Unknown {name} sample(s): {', '.join(missing[:5])}")
        if len(grp) < 2:
            raise ExpressionError(f"The {name} group needs at least 2 samples (replicates).")
    if set(control) & set(treatment):
        raise ExpressionError("A sample can't be in both groups.")


def _welch(m: np.ndarray, ci: list[int], ti: list[int], min_mean: float):
    a, b = m[:, ci], m[:, ti]
    mean_c, mean_t = np.nanmean(a, axis=1), np.nanmean(b, axis=1)
    lfc = mean_t - mean_c
    avg = (mean_c + mean_t) / 2
    with np.errstate(all="ignore"):
        t, p = stats.ttest_ind(b, a, axis=1, equal_var=False, nan_policy="omit")
    t, p = np.asarray(t, dtype=float), np.asarray(p, dtype=float)
    var_ok = (np.nanvar(a, axis=1) + np.nanvar(b, axis=1)) > 0
    keep = np.isfinite(p) & var_ok & (avg >= min_mean)
    fdr = np.full(len(p), np.nan)
    if keep.any():
        fdr[keep] = stats.false_discovery_control(p[keep], method="bh")
    return mean_c, mean_t, lfc, t, p, fdr, keep


def _deseq2(raw: np.ndarray, samples: list[str], ci: list[int], ti: list[int]):
    """DESeq2 method via PyDESeq2 (negative-binomial GLM, Wald test, BH with independent filtering)."""
    import pandas as pd  # heavy imports only when DESeq2 is used
    from pydeseq2.dds import DeseqDataSet
    from pydeseq2.default_inference import DefaultInference
    from pydeseq2.ds import DeseqStats

    cols = ci + ti
    counts = raw[:, cols]
    if not np.all(np.isfinite(counts)) or (counts < 0).any() or not np.allclose(counts, np.round(counts)):
        raise ExpressionError("DESeq2 needs raw, whole-number RNA-seq counts. For normalised or log values, use the "
                              "Welch t-test method.")
    keep_rows = counts.sum(axis=1) >= 10  # standard pre-filter: drop genes with <10 reads in total
    idx = np.where(keep_rows)[0]
    if len(idx) < 50:
        raise ExpressionError("Too few genes have enough reads for DESeq2 (need at least 50 with ≥10 reads).")
    names = [f"s{k}" for k in range(len(cols))]
    df = pd.DataFrame(np.round(counts[idx]).astype(int).T, index=names, columns=[f"g{i}" for i in idx])
    meta = pd.DataFrame({"condition": ["control"] * len(ci) + ["treatment"] * len(ti)}, index=names)
    # Serverless hosts have no process pools: use joblib threads (one CPU, so effectively sequential).
    inf = DefaultInference(n_cpus=1, backend="threading")
    dds = DeseqDataSet(counts=df, metadata=meta, design="~condition", refit_cooks=True, inference=inf, quiet=True)
    dds.deseq2()
    ds = DeseqStats(dds, contrast=["condition", "treatment", "control"], inference=inf, quiet=True)
    ds.summary()
    r = ds.results_df
    n = raw.shape[0]
    lfc, stat, p, padj = (np.full(n, np.nan) for _ in range(4))
    lfc[idx] = r["log2FoldChange"].to_numpy()
    stat[idx] = r["stat"].to_numpy()
    p[idx] = r["pvalue"].to_numpy()
    padj[idx] = r["padj"].to_numpy()
    normed = np.full((n, len(cols)), np.nan)
    normed[idx] = np.asarray(dds.layers["normed_counts"]).T
    logn = np.log2(normed + 1)
    mean_c = np.nanmean(logn[:, :len(ci)], axis=1)
    mean_t = np.nanmean(logn[:, len(ci):], axis=1)
    keep = np.isfinite(padj)
    import pydeseq2
    return mean_c, mean_t, lfc, stat, p, padj, keep, logn, len(idx), getattr(pydeseq2, "__version__", "")


def sample_structure(m: np.ndarray, names: list[str], groups: list[str], top: int = 500) -> dict | None:
    """PCA (scikit-learn) on the most variable genes, k-means agreement with the groups, and sample correlations."""
    from sklearn.cluster import KMeans
    from sklearn.decomposition import PCA
    from sklearn.metrics import adjusted_rand_score
    import sklearn

    x = m[np.all(np.isfinite(m), axis=1)]
    if x.shape[0] < 10 or x.shape[1] < 3:
        return None
    var = x.var(axis=1)
    x = x[np.argsort(var)[::-1][:top]]
    xs = (x - x.mean(axis=1, keepdims=True)).T  # samples × genes, gene-centred
    k = min(3, xs.shape[0] - 1)
    pca = PCA(n_components=k, random_state=0)
    pcs = pca.fit_transform(xs)
    km = KMeans(n_clusters=2, n_init=10, random_state=0).fit(pcs[:, :2])
    ari = adjusted_rand_score([0 if g == "control" else 1 for g in groups], km.labels_)
    corr = np.corrcoef(x.T)
    return {
        "pca": [{"sample": names[i], "group": groups[i], "pc1": round(float(pcs[i, 0]), 3),
                 "pc2": round(float(pcs[i, 1]), 3) if k > 1 else 0.0, "cluster": int(km.labels_[i])} for i in range(len(names))],
        "explained": [round(float(v) * 100, 1) for v in pca.explained_variance_ratio_],
        "kmeans_ari": round(float(ari), 3), "genes_used": int(x.shape[0]),
        "correlation": [[round(float(v), 3) for v in row] for row in corr],
        "software": f"scikit-learn {sklearn.__version__} (PCA, k-means, adjusted Rand index)",
    }


def analyse_matrix(genes: list[str], samples: list[str], raw: np.ndarray, control: list[str], treatment: list[str],
                   data_type: str = "auto", fc_cut: float = 1.0, fdr_cut: float = 0.05, min_mean: float = 0.0,
                   method: str = "welch", source_note: str = "") -> dict:
    _check_groups(samples, control, treatment)
    if len(genes) > MAX_GENES and method != "deseq2":
        raise ExpressionError(f"At most {MAX_GENES:,} genes are supported.")
    detected = detect_type(raw)
    used = detected if data_type == "auto" else data_type
    ci = [samples.index(s) for s in control]
    ti = [samples.index(s) for s in treatment]
    deseq_info = ""
    if method == "deseq2":
        mean_c, mean_t, lfc, t, p, fdr, keep, logn, n_filtered, ver = _deseq2(raw, samples, ci, ti)
        used = "counts"
        m_sel = logn  # log2 normalised counts, columns = control then treatment
        deseq_info = f"{n_filtered:,} genes with ≥10 reads were tested"
        software = f"PyDESeq2 {ver} (DESeq2 method in Python), scikit-learn for PCA"
    else:
        m = transform(raw, used)
        mean_c, mean_t, lfc, t, p, fdr, keep = _welch(m, ci, ti, min_mean)
        m_sel = m[:, ci + ti]
        software = f"NumPy {np.__version__}, SciPy {scipy.__version__} (Welch's t-test, Benjamini–Hochberg FDR)"

    sig_up = keep & (fdr < fdr_cut) & (lfc >= fc_cut)
    sig_down = keep & (fdr < fdr_cut) & (lfc <= -fc_cut)
    order = np.argsort(np.where(keep, p, np.inf), kind="stable")
    if len(order) > MAX_GENES:  # keep responses small: all tested genes first, then untested up to the cap
        order = order[:MAX_GENES]

    def col(x, digits):
        return [None if not np.isfinite(v) else round(float(v), digits) for v in x[order]]

    def sci(x):
        return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in x[order]]

    calls = np.where(sig_up, "up", np.where(sig_down, "down", ""))
    columns = {
        "gene": [genes[i] for i in order],
        "mean_control": col(mean_c, 3), "mean_treatment": col(mean_t, 3),
        "log2fc": col(lfc, 3), "t": col(t, 3), "p": sci(p), "fdr": sci(fdr),
        "tested": [bool(keep[i]) for i in order], "call": [str(calls[i]) for i in order],
    }

    top_idx = [i for i in order[:40] if keep[i]]
    heat = []
    for i in top_idx:
        row = m_sel[i]
        sd = np.nanstd(row)
        z = (row - np.nanmean(row)) / sd if sd > 0 else np.zeros_like(row)
        heat.append({"gene": genes[i], "z": [None if not np.isfinite(v) else round(float(v), 3) for v in z]})

    names = [samples[c] for c in ci + ti]
    groups = ["control"] * len(ci) + ["treatment"] * len(ti)
    structure = sample_structure(m_sel, names, groups)

    return {
        "genes_total": len(genes), "genes_tested": int(keep.sum()),
        "samples": samples, "control": control, "treatment": treatment,
        "data_type_detected": detected, "data_type_used": used, "method_id": method,
        "thresholds": {"log2fc": fc_cut, "fdr": fdr_cut, "min_mean": min_mean},
        "up": int(sig_up.sum()), "down": int(sig_down.sum()),
        "columns": columns,
        "heatmap": {"samples": names, "groups": groups, "rows": heat},
        "structure": structure,
        "method": (method_text_deseq2(deseq_info) if method == "deseq2" else method_text(used)) + (f" Data: {source_note}" if source_note else ""),
        "software": software,
        "label": "computed",
    }


def method_text_deseq2(info: str) -> str:
    return ("Differential expression with the DESeq2 method (PyDESeq2): median-of-ratios size factors, negative-binomial "
            "GLM with empirical-Bayes dispersion shrinkage, Wald test for treatment vs control, Cook's-distance outlier "
            f"refitting, and Benjamini–Hochberg adjusted p-values with independent filtering; {info}. Fold changes are "
            "maximum-likelihood estimates (not shrunken).")


def method_text(used: str) -> str:
    pre = {"counts": "Raw counts were normalised to counts per million (CPM) and transformed to log2(CPM + 1).",
           "linear": "Values were transformed to log2(value + 1).",
           "log": "Values were used as supplied (log scale)."}[used]
    note = (" For RNA-seq counts, count-based methods (DESeq2, edgeR, limma-voom) are the standard for publication; "
            "use these results as a screen." if used == "counts" else "")
    return (f"{pre} For each gene, log2 fold change = mean(treatment) − mean(control); significance by Welch's "
            f"two-sample t-test with Benjamini–Hochberg false discovery rate correction across tested genes. "
            f"Genes with zero variance were not tested.{note}")


def summary_for_ai(r: dict, top: int = 15) -> str:
    lines = [r["method"],
             f"Control: {', '.join(r['control'])}. Treatment: {', '.join(r['treatment'])}.",
             f"{r['genes_tested']} of {r['genes_total']} genes tested. Significant at FDR < {r['thresholds']['fdr']} and "
             f"|log2FC| ≥ {r['thresholds']['log2fc']}: {r['up']} up, {r['down']} down.",
             "Top genes by p-value:"]
    c = r["columns"]
    shown = 0
    for i, g in enumerate(c["gene"]):
        if shown >= top:
            break
        if c["tested"][i]:
            call = c["call"][i]
            lines.append(f"{g}: log2FC {c['log2fc'][i]}, p {c['p'][i]}, FDR {c['fdr'][i]}{' (' + call + ')' if call else ''}")
            shown += 1
    return "\n".join(lines)


def example_table(seed: int = 7) -> str:
    """A SIMULATED dataset (not real biology) for trying the tool: 300 genes, 3 control + 3 treated."""
    rng = np.random.default_rng(seed)
    n = 300
    base = rng.uniform(4, 12, n)
    effect = np.zeros(n)
    effect[:15] = rng.uniform(2.0, 4.0, 15)
    effect[15:30] = -rng.uniform(2.0, 4.0, 15)
    names = [f"GENE{i + 1:03d}" for i in range(n)]
    perm = rng.permutation(n)
    out = io.StringIO()
    out.write("gene,ctrl_1,ctrl_2,ctrl_3,treat_1,treat_2,treat_3\n")
    for j in perm:
        c = base[j] + rng.normal(0, 0.25, 3)
        t = base[j] + effect[j] + rng.normal(0, 0.25, 3)
        out.write(names[j] + "," + ",".join(f"{v:.3f}" for v in [*c, *t]) + "\n")
    return out.getvalue()
