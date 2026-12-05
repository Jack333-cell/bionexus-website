"""Amplicon (16S/ITS) community analysis on a feature table — the core-metrics steps of QIIME 2.

Input: a feature table (QIIME 2 / BIOM TSV with features as rows, or a mothur .shared file),
optional taxonomy column, and sample metadata. Steps, all computed with NumPy/SciPy:
  * rarefaction to an even depth (random subsampling without replacement, fixed seed)
  * alpha diversity: observed features, Shannon (log base 2, as QIIME 2), Simpson (1 − D), Pielou evenness, Chao1
  * Kruskal-Wallis test of alpha diversity between groups
  * beta diversity: Bray-Curtis and Jaccard distances, principal coordinates analysis (PCoA)
  * PERMANOVA (pseudo-F, 999 permutations) between groups
  * relative abundance of the top taxa at a chosen rank, per group
"""
from __future__ import annotations

import io
import os
import re

import numpy as np
import pandas as pd
from scipy import stats
from scipy.spatial.distance import pdist, squareform

DATA = os.path.join(os.path.dirname(__file__), "data")
MAX_SAMPLES, MAX_FEATURES = 1000, 30000
RANKS = {"phylum": "p", "class": "c", "order": "o", "family": "f", "genus": "g"}


class MicrobiomeError(ValueError):
    pass


def example() -> tuple[str, str]:
    return (open(os.path.join(DATA, "example_microbiome_table.tsv")).read(),
            open(os.path.join(DATA, "example_microbiome_metadata.tsv")).read())


def read_table(text: str) -> tuple[pd.DataFrame, pd.Series | None]:
    """Return counts (samples × features) and taxonomy (per feature) from QIIME 2/BIOM TSV or mothur shared."""
    lines = [l for l in text.splitlines() if l.strip() and not (l.startswith("#") and not l.startswith("#OTU") and not l.startswith("#Feature"))]
    if not lines:
        raise MicrobiomeError("The feature table is empty.")
    df = pd.read_csv(io.StringIO("\n".join(lines)), sep="\t", dtype=str)
    cols = [c.lower() for c in df.columns]
    if cols[:3] == ["label", "group", "numotus"]:  # mothur .shared: samples are rows
        df = df.set_index(df.columns[1]).drop(columns=[df.columns[0], df.columns[2]])
        tax = None
    else:
        df = df.set_index(df.columns[0])
        tax_col = next((c for c in df.columns if c.lower() in ("taxonomy", "taxon")), None)
        tax = df.pop(tax_col) if tax_col else None
        df = df.T
    try:
        counts = df.apply(pd.to_numeric, errors="raise").fillna(0)
    except ValueError:
        raise MicrobiomeError("The feature table must contain counts only (plus an optional 'taxonomy' column).")
    counts.index = counts.index.astype(str)
    if counts.shape[0] > MAX_SAMPLES or counts.shape[1] > MAX_FEATURES:
        raise MicrobiomeError(f"Up to {MAX_SAMPLES} samples and {MAX_FEATURES:,} features. Filter rare features first.")
    if counts.shape[0] < 3:
        raise MicrobiomeError("At least 3 samples are needed.")
    if (counts.values < 0).any():
        raise MicrobiomeError("Counts cannot be negative.")
    if not np.allclose(counts.values, np.round(counts.values)):
        raise MicrobiomeError("Use raw counts (whole numbers), not relative abundances.")
    return counts.astype(np.int64), tax


def read_metadata(text: str) -> pd.DataFrame:
    lines = [l for l in text.splitlines() if l.strip() and not l.lower().startswith("#q2:types")]
    if not lines:
        return pd.DataFrame()
    md = pd.read_csv(io.StringIO("\n".join(lines)), sep="\t", dtype=str)
    md = md.set_index(md.columns[0])
    md.index = md.index.astype(str)
    return md


def rarefy(counts: pd.DataFrame, depth: int, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    keep = counts.sum(axis=1) >= depth
    out = np.zeros((int(keep.sum()), counts.shape[1]), dtype=np.int64)
    for i, row in enumerate(counts[keep].values):
        out[i] = rng.multivariate_hypergeometric(row, depth)
    return pd.DataFrame(out, index=counts.index[keep], columns=counts.columns)


def alpha(counts: pd.DataFrame) -> pd.DataFrame:
    x = counts.values.astype(float)
    n = x.sum(axis=1, keepdims=True)
    p = np.divide(x, n, out=np.zeros_like(x), where=n > 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        shannon = -np.nansum(np.where(p > 0, p * np.log2(p), 0), axis=1)
    observed = (x > 0).sum(axis=1)
    simpson = 1 - (p ** 2).sum(axis=1)
    pielou = np.divide(shannon, np.log2(observed), out=np.zeros_like(shannon), where=observed > 1)
    f1, f2 = (x == 1).sum(axis=1), (x == 2).sum(axis=1)
    chao1 = observed + np.where(f2 > 0, f1 ** 2 / (2 * np.maximum(f2, 1)), f1 * (f1 - 1) / 2)
    return pd.DataFrame({"observed_features": observed, "shannon": shannon, "simpson": simpson, "pielou_evenness": pielou, "chao1": chao1},
                        index=counts.index).round(4)


def pcoa(d: np.ndarray, k: int = 3) -> tuple[np.ndarray, np.ndarray]:
    n = d.shape[0]
    j = np.eye(n) - np.ones((n, n)) / n
    b = -0.5 * j @ (d ** 2) @ j
    vals, vecs = np.linalg.eigh(b)
    order = np.argsort(vals)[::-1]
    vals, vecs = vals[order], vecs[:, order]
    pos = vals > 1e-10
    coords = vecs[:, :k] * np.sqrt(np.maximum(vals[:k], 0))
    total = vals[pos].sum()
    explained = vals[:k] / total if total > 0 else np.zeros(k)
    return coords, explained


def permanova(d: np.ndarray, groups: np.ndarray, permutations: int = 999, seed: int = 42) -> dict:
    n = len(groups)
    labels = np.unique(groups)
    a = len(labels)
    if a < 2 or a >= n:
        return {}
    d2 = d ** 2
    if not np.any(d2):
        return {"note": "All distances are zero; PERMANOVA is undefined."}

    def f_stat(g):
        ss_t = d2[np.triu_indices(n, 1)].sum() / n
        ss_w = 0.0
        for lab in labels:
            idx = np.where(g == lab)[0]
            if len(idx) > 1:
                sub = d2[np.ix_(idx, idx)]
                ss_w += sub[np.triu_indices(len(idx), 1)].sum() / len(idx)
        ss_a = ss_t - ss_w
        return (ss_a / (a - 1)) / (ss_w / (n - a)) if ss_w > 0 else np.inf

    f0 = f_stat(groups)
    rng = np.random.default_rng(seed)
    perm = np.array([f_stat(rng.permutation(groups)) for _ in range(permutations)])
    p = (np.sum(perm >= f0) + 1) / (permutations + 1)
    return {"pseudo_F": round(float(f0), 4), "p_value": round(float(p), 4), "permutations": permutations, "groups": int(a), "n": int(n)}


def _rank_name(tax: str, rank: str) -> str:
    """Name at a rank; if unclassified there, the deepest classified higher rank, e.g. 'Lachnospiraceae (unclassified)'."""
    order = ["k", "p", "c", "o", "f", "g"]
    parts = [t.strip() for t in re.split(r"[;|]", tax or "") if t.strip()]
    by = {}
    if any("__" in t for t in parts):
        for t in parts:
            code, _, name = t.partition("__")
            by[code.strip().lower()[:1]] = name.strip()
    else:
        by = {order[i]: re.sub(r"\(\d+\)", "", p) for i, p in enumerate(parts[:6])}
    bad = lambda n: (not n) or n.lower() in ("unclassified", "uncultured", "unknown", "nan") or n.lower().endswith("_unclassified")
    i = order.index(RANKS[rank])
    if not bad(by.get(order[i], "")):
        return by[order[i]]
    for j in range(i - 1, -1, -1):
        n = by.get(order[j], "")
        if not bad(n):
            return f"{n} (unclassified)"
    return "Unclassified"


def analyse(table_text: str, metadata_text: str = "", group: str = "", depth: int | None = None, rank: str = "genus") -> dict:
    counts, tax = read_table(table_text)
    md = read_metadata(metadata_text) if metadata_text.strip() else pd.DataFrame()
    depths = counts.sum(axis=1)
    if depth is None or depth <= 0:
        # Default: the smallest library if it is at least half the median, else the 10th percentile (keeps ≥ 90 % of samples).
        depth = int(depths.min()) if depths.min() >= 0.5 * depths.median() else int(depths.quantile(0.1))
    rare = rarefy(counts, depth)
    dropped = sorted(set(counts.index) - set(rare.index))
    if rare.shape[0] < 3:
        raise MicrobiomeError(f"Only {rare.shape[0]} samples have at least {depth:,} reads. Choose a lower rarefaction depth.")
    a = alpha(rare)
    bc = squareform(pdist(rare.values, "braycurtis"))
    jac = squareform(pdist(rare.values > 0, "jaccard"))
    coords_bc, expl_bc = pcoa(bc)
    coords_j, expl_j = pcoa(jac)

    groups = None
    group_tests, perm = {}, {}
    if group:
        if group not in md.columns:
            raise MicrobiomeError(f"Column '{group}' is not in the metadata.")
        g = md[group].reindex(rare.index)
        ok = g.notna() & (g.astype(str).str.strip() != "")
        groups = g.where(ok, "NA").astype(str).values
        valid = ok.values
        labels = sorted(set(groups[valid]))
        if len(labels) >= 2:
            for m in a.columns:
                samples = [a[m].values[valid & (groups == l)] for l in labels]
                if all(len(s) >= 2 for s in samples):
                    h, p = stats.kruskal(*samples)
                    group_tests[m] = {"H": round(float(h), 4), "p_value": float(f"{p:.4g}")}
            idx = np.where(valid)[0]
            perm = {"bray_curtis": permanova(bc[np.ix_(idx, idx)], groups[idx]), "jaccard": permanova(jac[np.ix_(idx, idx)], groups[idx])}

    taxa = None
    if tax is not None and rank in RANKS:
        names = tax.reindex(rare.columns).fillna("").map(lambda t: _rank_name(t, rank))
        rel = rare.div(rare.sum(axis=1), axis=0)
        agg = rel.T.groupby(names.values).sum().T
        top = agg.mean().sort_values(ascending=False).index[:10]
        agg_top = agg[top].copy()
        agg_top["Other"] = 1 - agg_top.sum(axis=1)
        if groups is not None:
            by = agg_top.groupby(groups).mean()
            taxa = {"rank": rank, "taxa": list(agg_top.columns), "groups": list(by.index),
                    "values": by.round(4).values.tolist(), "per_sample": agg_top.round(4).to_dict(orient="index")}
        else:
            taxa = {"rank": rank, "taxa": list(agg_top.columns), "groups": ["All samples"],
                    "values": [agg_top.mean().round(4).tolist()], "per_sample": agg_top.round(4).to_dict(orient="index")}

    samples = list(rare.index)
    return {
        "n_samples": int(counts.shape[0]), "n_features": int(counts.shape[1]), "depth": depth,
        "depth_stats": {"min": int(depths.min()), "median": int(depths.median()), "max": int(depths.max())},
        "dropped": dropped, "metadata_columns": list(md.columns), "group": group,
        "samples": samples, "groups": list(groups) if groups is not None else None,
        "alpha": a.reset_index(names="sample").to_dict(orient="records"), "alpha_tests": group_tests,
        "pcoa": {"bray_curtis": {"coords": np.round(coords_bc[:, :2], 5).tolist(), "explained": np.round(expl_bc[:2], 4).tolist()},
                 "jaccard": {"coords": np.round(coords_j[:, :2], 5).tolist(), "explained": np.round(expl_j[:2], 4).tolist()}},
        "permanova": perm, "taxa": taxa,
        "method": f"Rarefied to {depth:,} reads per sample (seed 42); Shannon uses log2 as in QIIME 2; Bray-Curtis on counts, Jaccard on presence/absence; "
                  "PCoA by eigendecomposition of the double-centred distance matrix; PERMANOVA with 999 permutations.",
    }


def qiime2_script(group: str = "body-site", depth: int = 1000) -> str:
    g = re.sub(r"[^A-Za-z0-9_.-]", "_", group) or "group"
    return f"""#!/usr/bin/env bash
# QIIME 2 amplicon workflow (outline) — generated by BioNexus. Run in a QIIME 2 amplicon environment.
set -euo pipefail
# 1. Import demultiplexed paired-end reads (manifest) and denoise with DADA2
qiime tools import --type 'SampleData[PairedEndSequencesWithQuality]' --input-path manifest.tsv \\
  --output-path demux.qza --input-format PairedEndFastqManifestPhred33V2
qiime dada2 denoise-paired --i-demultiplexed-seqs demux.qza --p-trunc-len-f 240 --p-trunc-len-r 160 \\
  --o-table table.qza --o-representative-sequences rep-seqs.qza --o-denoising-stats dada2-stats.qza
# 2. Taxonomy with a pre-trained classifier (e.g. SILVA 138 or Greengenes2)
qiime feature-classifier classify-sklearn --i-classifier classifier.qza --i-reads rep-seqs.qza --o-classification taxonomy.qza
# 3. Phylogeny and core diversity metrics
qiime phylogeny align-to-tree-mafft-fasttree --i-sequences rep-seqs.qza --o-alignment aligned.qza \\
  --o-masked-alignment masked.qza --o-tree unrooted-tree.qza --o-rooted-tree rooted-tree.qza
qiime diversity core-metrics-phylogenetic --i-phylogeny rooted-tree.qza --i-table table.qza \\
  --p-sampling-depth {depth} --m-metadata-file sample-metadata.tsv --output-dir core-metrics-results
qiime diversity beta-group-significance --i-distance-matrix core-metrics-results/bray_curtis_distance_matrix.qza \\
  --m-metadata-file sample-metadata.tsv --m-metadata-column {g} --p-pairwise --o-visualization bray-curtis-{g}.qzv
# 4. Export the feature table with taxonomy for BioNexus → Microbiome
qiime tools export --input-path table.qza --output-path exported && qiime tools export --input-path taxonomy.qza --output-path exported
biom add-metadata -i exported/feature-table.biom -o exported/table-tax.biom --observation-metadata-fp exported/taxonomy.tsv \\
  --sc-separated taxonomy --observation-header OTUID,taxonomy,confidence
biom convert -i exported/table-tax.biom -o feature-table.tsv --to-tsv --header-key taxonomy
"""
