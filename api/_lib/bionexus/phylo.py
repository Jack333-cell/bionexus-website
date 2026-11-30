"""Multiple sequence alignment (Clustal Omega at EMBL-EBI) and distance-based phylogenetic trees (Biopython).

Distance models follow MEGA's standard choices:
  * p-distance — proportion of differing sites (pairwise deletion of gaps)
  * Jukes–Cantor (DNA): d = −3/4 · ln(1 − 4/3 · p)
  * Poisson (protein): d = −ln(1 − p)
Trees: neighbour-joining or UPGMA (Bio.Phylo.TreeConstruction); bootstrap by resampling alignment columns.
"""
from __future__ import annotations

import io
import math
import re

import numpy as np
import requests
from Bio import AlignIO, Phylo
from Bio.Phylo.Consensus import get_support
from Bio.Phylo.TreeConstruction import DistanceMatrix, DistanceTreeConstructor

EBI = "https://www.ebi.ac.uk/Tools/services/rest/clustalo"
UA = {"User-Agent": "BioNexus/1.0 (https://bionexus.co.ke; hello@bionexus.co.ke)"}
JOB_RE = re.compile(r"^clustalo-[A-Za-z0-9-]{10,80}$")
MAX_SEQS, MAX_LEN = 60, 8000


class PhyloError(RuntimeError):
    pass


def parse_fasta(text: str) -> list[tuple[str, str]]:
    recs, name, buf = [], None, []
    for ln in (text or "").splitlines():
        ln = ln.strip()
        if not ln:
            continue
        if ln.startswith(">"):
            if name is not None:
                recs.append((name, "".join(buf)))
            name, buf = ln[1:].strip() or f"seq{len(recs) + 1}", []
        elif name is not None:
            buf.append(re.sub(r"[^A-Za-z*-]", "", ln))
    if name is not None:
        recs.append((name, "".join(buf)))
    return recs


def clean_records(text: str) -> tuple[list[tuple[str, str]], str]:
    recs = parse_fasta(text)
    if len(recs) < 3:
        raise PhyloError("Paste at least 3 sequences in FASTA format (each starting with '>name').")
    if len(recs) > MAX_SEQS:
        raise PhyloError(f"At most {MAX_SEQS} sequences are supported on the web.")
    out, seen = [], set()
    for name, seq in recs:
        seq = seq.upper().replace("*", "")
        if len(seq) < 10:
            raise PhyloError(f"'{name}' is shorter than 10 letters.")
        if len(seq) > MAX_LEN:
            raise PhyloError(f"'{name}' is longer than {MAX_LEN:,} letters.")
        short = re.sub(r"[^A-Za-z0-9_.|-]", "_", name.split()[0])[:40] or "seq"
        base, k = short, 2
        while short in seen:
            short, k = f"{base}_{k}", k + 1
        seen.add(short)
        out.append((short, seq))
    letters = set("".join(s for _, s in out)) - set("-")
    stype = "dna" if letters <= set("ACGTUNRYKMSWBDHV") else "protein"
    return out, stype


def submit(text: str) -> dict:
    recs, stype = clean_records(text)
    fasta = "\n".join(f">{n}\n{s}" for n, s in recs)
    r = requests.post(f"{EBI}/run", headers={**UA, "Accept": "text/plain"}, timeout=40, data={
        "email": "hello@bionexus.co.ke", "stype": stype, "outfmt": "fa", "sequence": fasta, "title": "BioNexus"})
    if r.status_code != 200 or not JOB_RE.match(r.text.strip()):
        raise PhyloError("EMBL-EBI didn't accept the alignment job. " + re.sub("<[^>]+>", " ", r.text)[:200])
    return {"job": r.text.strip(), "stype": stype, "n": len(recs), "wait": 4}


def status(job: str) -> str:
    return requests.get(f"{EBI}/status/{job}", headers={**UA, "Accept": "text/plain"}, timeout=20).text.strip()


def fetch_alignment(job: str) -> str:
    r = requests.get(f"{EBI}/result/{job}/aln-fasta", headers=UA, timeout=40)
    r.raise_for_status()
    return r.text


def _matrix(aln) -> np.ndarray:
    return np.array([list(str(rec.seq).upper()) for rec in aln])


def distances(arr: np.ndarray, stype: str, model: str) -> np.ndarray:
    """Pairwise distances with pairwise deletion of gaps/ambiguous sites."""
    n = arr.shape[0]
    valid_letters = list("ACGT") if stype == "dna" else list("ACDEFGHIKLMNPQRSTVWY")
    valid = np.isin(arr, valid_letters)
    d = np.zeros((n, n))
    for i in range(n):
        for j in range(i):
            both = valid[i] & valid[j]
            sites = both.sum()
            p = float((arr[i][both] != arr[j][both]).sum() / sites) if sites else 1.0
            if model == "jc" and stype == "dna":
                x = 1 - 4 / 3 * p
                v = -0.75 * math.log(x) if x > 0 else 5.0
            elif model == "poisson" and stype == "protein":
                v = -math.log(1 - p) if p < 1 else 5.0
            else:
                v = p
            d[i, j] = d[j, i] = v
    return d


def _tree(names: list[str], d: np.ndarray, method: str):
    lower = [[float(d[i, j]) for j in range(i + 1)] for i in range(len(names))]
    dm = DistanceMatrix(names, lower)
    c = DistanceTreeConstructor()
    t = c.nj(dm) if method == "nj" else c.upgma(dm)
    for cl in t.get_nonterminals():
        cl.name = None
    return t


def _layout(tree) -> dict:
    """Rectangular layout: x = distance from root, y = leaf order."""
    tree.ladderize()
    depths = tree.depths() or {}
    if not max(depths.values(), default=0):
        depths = tree.depths(unit_branch_lengths=True)
    leaves = tree.get_terminals()
    ypos = {leaf: i for i, leaf in enumerate(leaves)}

    def y_of(cl):
        if cl in ypos:
            return ypos[cl]
        ys = [y_of(c) for c in cl.clades]
        ypos[cl] = (min(ys) + max(ys)) / 2
        return ypos[cl]

    y_of(tree.root)
    nodes, edges = [], []
    for cl in tree.find_clades(order="preorder"):
        nodes.append({"x": round(depths.get(cl, 0.0), 5), "y": ypos[cl], "name": cl.name if cl.is_terminal() else "",
                      "support": None if cl.is_terminal() or cl.confidence is None else round(cl.confidence),
                      "leaf": cl.is_terminal()})
        for ch in cl.clades:
            edges.append({"x1": round(depths.get(cl, 0.0), 5), "y1": ypos[cl], "x2": round(depths.get(ch, 0.0), 5),
                          "y2": ypos[ch], "len": round(ch.branch_length or 0.0, 5)})
    return {"nodes": nodes, "edges": edges, "leaves": len(leaves),
            "max_x": round(max(depths.values(), default=1.0) or 1.0, 5)}


def build(aln_fasta: str, stype: str, method: str = "nj", model: str = "p", bootstrap: int = 0) -> dict:
    aln = AlignIO.read(io.StringIO(aln_fasta), "fasta")
    names = [rec.id for rec in aln]
    arr = _matrix(aln)
    d = distances(arr, stype, model)
    tree = _tree(names, d, method)
    if bootstrap:
        bootstrap = int(min(bootstrap, 1000 if arr.size <= 60_000 else 200 if arr.size <= 300_000 else 100))
        rng = np.random.default_rng(0)
        reps = []
        L = arr.shape[1]
        for _ in range(bootstrap):
            cols = rng.integers(0, L, L)
            reps.append(_tree(names, distances(arr[:, cols], stype, model), method))
        tree = get_support(tree, reps)
    tree.root.confidence = None  # support at the root is meaningless
    newick = io.StringIO()
    Phylo.write(tree, newick, "newick")
    # percent identity matrix and per-column conservation
    n, L = arr.shape
    gap = arr == "-"
    pim = np.zeros((n, n))
    for i in range(n):
        for j in range(n):
            both = ~gap[i] & ~gap[j]
            pim[i, j] = 100 * float((arr[i][both] == arr[j][both]).sum() / both.sum()) if both.sum() else 0.0
    cons = []
    for c in range(L):
        col = arr[:, c]
        letters = col[col != "-"]
        if letters.size == 0:
            cons.append(0.0)
            continue
        _, counts = np.unique(letters, return_counts=True)
        cons.append(round(float(counts.max() / n), 3))
    model_name = {"p": "p-distance", "jc": "Jukes–Cantor", "poisson": "Poisson correction"}[model]
    return {
        "names": names, "length": L, "stype": stype,
        "alignment": [{"name": rec.id, "seq": str(rec.seq)} for rec in aln],
        "conservation": cons, "identical_columns": int(sum(1 for c in cons if c == 1.0)),
        "identity_matrix": [[round(float(v), 1) for v in row] for row in pim],
        "distance_matrix": [[round(float(v), 4) for v in row] for row in d],
        "newick": newick.getvalue().strip(), "layout": _layout(tree),
        "method": f"{'Neighbour-joining' if method == 'nj' else 'UPGMA'} tree from {model_name} distances "
                  f"(pairwise deletion of gaps){f', {bootstrap} bootstrap replicates' if bootstrap else ''}; alignment by Clustal Omega.",
        "mega": to_mega(names, [str(r.seq) for r in aln], stype),
        "software": "Clustal Omega (EMBL-EBI), Biopython Bio.Phylo, NumPy",
        "label": "computed",
    }


def to_mega(names: list[str], seqs: list[str], stype: str) -> str:
    lines = ["#mega", "!Title BioNexus alignment;", f"!Format DataType={'DNA' if stype == 'dna' else 'Protein'} indel=-;", ""]
    for n, s in zip(names, seqs):
        lines.append(f"#{n}")
        lines.extend(s[i:i + 60] for i in range(0, len(s), 60))
    return "\n".join(lines) + "\n"
