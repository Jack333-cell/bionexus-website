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
            fc_cut: float = 1.0, fdr_cut: float = 0.05, min_mean: float = 0.0) -> dict:
    genes, samples, raw = read_table(text)
    for name, grp in (("control", control), ("treatment", treatment)):
        missing = [s for s in grp if s not in samples]
        if missing:
            raise ExpressionError(f"Unknown {name} sample(s): {', '.join(missing[:5])}")
        if len(grp) < 2:
            raise ExpressionError(f"The {name} group needs at least 2 samples (replicates).")
    if set(control) & set(treatment):
        raise ExpressionError("A sample can't be in both groups.")
    detected = detect_type(raw)
    used = detected if data_type == "auto" else data_type
    m = transform(raw, used)
    ci = [samples.index(s) for s in control]
    ti = [samples.index(s) for s in treatment]
    a, b = m[:, ci], m[:, ti]

    mean_c, mean_t = np.nanmean(a, axis=1), np.nanmean(b, axis=1)
    lfc = mean_t - mean_c
    avg = (mean_c + mean_t) / 2
    with np.errstate(all="ignore"):
        t, p = stats.ttest_ind(b, a, axis=1, equal_var=False, nan_policy="omit")
    t, p = np.asarray(t, dtype=float), np.asarray(p, dtype=float)

    var_ok = (np.nanvar(a, axis=1) + np.nanvar(b, axis=1)) > 0
    keep = np.isfinite(p) & var_ok & (avg >= min_mean)
    fdr = np.full(len(genes), np.nan)
    if keep.any():
        fdr[keep] = stats.false_discovery_control(p[keep], method="bh")

    sig_up = keep & (fdr < fdr_cut) & (lfc >= fc_cut)
    sig_down = keep & (fdr < fdr_cut) & (lfc <= -fc_cut)

    order = np.argsort(np.where(keep, p, np.inf), kind="stable")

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

    # Heatmap: top genes by p, z-scored per gene across the chosen samples
    top_idx = [i for i in order[:40] if keep[i]]
    cols = ci + ti
    heat = []
    for i in top_idx:
        row = m[i, cols]
        sd = np.nanstd(row)
        z = (row - np.nanmean(row)) / sd if sd > 0 else np.zeros_like(row)
        heat.append({"gene": genes[i], "z": [None if not np.isfinite(v) else round(float(v), 3) for v in z]})

    return {
        "genes_total": len(genes), "genes_tested": int(keep.sum()),
        "samples": samples, "control": control, "treatment": treatment,
        "data_type_detected": detected, "data_type_used": used,
        "thresholds": {"log2fc": fc_cut, "fdr": fdr_cut, "min_mean": min_mean},
        "up": int(sig_up.sum()), "down": int(sig_down.sum()),
        "columns": columns,
        "heatmap": {"samples": [samples[c] for c in cols], "groups": ["control"] * len(ci) + ["treatment"] * len(ti), "rows": heat},
        "method": method_text(used),
        "software": f"NumPy {np.__version__}, SciPy {scipy.__version__} (Welch's t-test, Benjamini–Hochberg FDR)",
        "label": "computed",
    }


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
