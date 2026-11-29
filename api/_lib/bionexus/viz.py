"""Chart data for the visualisation page. Every value is computed with Biopython."""
from __future__ import annotations

from collections import Counter

from Bio.SeqUtils import GC_skew, gc_fraction
from Bio.SeqUtils.IsoelectricPoint import IsoelectricPoint
from Bio.SeqUtils.ProtParam import ProteinAnalysis
from Bio.SeqUtils.ProtParamData import kd

from . import dna, protein

MAX_POINTS = 1500


def _step(n: int, window: int) -> int:
    return max(1, window // 4, (n - window) // MAX_POINTS + 1)


def dna_charts(seq: str, window: int = 100) -> dict:
    n = len(seq)
    window = max(10, min(window, n))
    step = _step(n, window)

    gc_x, gc_y = [], []
    for i in range(0, n - window + 1, step):
        gc_x.append(i + window // 2 + 1)
        gc_y.append(round(100 * gc_fraction(seq[i: i + window], ambiguous="ignore"), 2))

    # GC skew (G−C)/(G+C) per non-overlapping window, as defined in Biopython GC_skew
    skew = [round(v, 4) for v in GC_skew(seq, window)]
    skew_x = [i * window + min(window, n - i * window) // 2 + 1 for i in range(len(skew))]
    cum, total = [], 0.0
    for v in skew:
        total += v
        cum.append(round(total, 4))

    counts = {b: seq.count(b) for b in "ACGT"}
    other = n - sum(counts.values())
    composition = [{"label": b, "value": round(100 * c / n, 2), "count": c} for b, c in counts.items()]
    if other:
        composition.append({"label": "N/other", "value": round(100 * other / n, 2), "count": other})

    pairs = Counter(seq[i: i + 2] for i in range(n - 1))
    dinuc = []
    for a in "ACGT":
        for b in "ACGT":
            c = pairs.get(a + b, 0)
            dinuc.append({"label": a + b, "value": round(100 * c / max(1, n - 1), 2), "count": c})

    return {
        "kind": "dna",
        "length": n,
        "gc_percent": round(100 * gc_fraction(seq, ambiguous="ignore"), 2),
        "window": window,
        "gc_window": {"x": gc_x, "y": gc_y},
        "gc_skew": {"x": skew_x, "y": skew},
        "gc_skew_cumulative": {"x": skew_x, "y": cum},
        "composition": composition,
        "dinucleotides": dinuc,
    }


def protein_charts(seq: str, window: int = 9) -> dict:
    seq = "".join(c for c in seq if c in protein.STANDARD_AA)  # Kyte–Doolittle covers the 20 standard residues
    if not seq:
        raise protein.ProteinError("No standard amino acids found in the sequence.")
    n = len(seq)
    pa = ProteinAnalysis(seq)
    hyd = None
    if n >= 3:
        w = max(3, min(window, n if n % 2 else n - 1))
        vals = pa.protein_scale(kd, w)
        hyd = {"x": list(range(w // 2 + 1, w // 2 + 1 + len(vals))), "y": [round(v, 3) for v in vals], "window": w}

    counts = pa.count_amino_acids()
    composition = [{"label": a, "value": round(100 * c / n, 2), "count": c} for a, c in counts.items()]

    ip = IsoelectricPoint(seq)
    ph = [round(x * 0.25, 2) for x in range(0, 57)]  # pH 0–14
    charge = [round(ip.charge_at_pH(p), 3) for p in ph]

    return {
        "kind": "protein",
        "length": n,
        "isoelectric_point": round(ip.pi(), 2),
        "window": hyd["window"] if hyd else window,
        "hydropathy": hyd,
        "composition": composition,
        "charge_curve": {"x": ph, "y": charge},
    }


def build(text: str, kind: str, window: int | None, record_id: str | None) -> dict:
    """Parse the input as DNA or protein and return chart data."""
    if kind == "dna":
        records = dna.parse_input(text)
        rid, seq = _pick(records, record_id)
        out = dna_charts(seq, window or 100)
    else:
        records = protein.parse_input(text)
        rid, seq = _pick(records, record_id)
        out = protein_charts(seq, window or 9)
    out.update({
        "seq_id": rid,
        "records": [r for r, _ in records][:500],
        "software": f"Biopython {__import__('Bio').__version__} (Bio.SeqUtils)",
        "label": "computed",
    })
    return out


def _pick(records, record_id):
    if record_id:
        for r in records:
            if r[0] == record_id:
                return r
    return records[0]
