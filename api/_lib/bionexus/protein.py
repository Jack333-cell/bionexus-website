"""Protein physicochemical analysis — Biopython ProtParam (ExPASy ProtParam equivalents)."""
from __future__ import annotations

import io
import re
from dataclasses import dataclass

import Bio
from Bio import SeqIO
from Bio.SeqUtils.ProtParam import ProteinAnalysis
from Bio.SeqUtils.ProtParamData import kd

STANDARD_AA = set("ACDEFGHIKLMNPQRSTVWY")
ALLOWED = STANDARD_AA | set("BXZUO*")
MAX_LENGTH = 50_000


class ProteinError(ValueError):
    pass


@dataclass
class ProteinResult:
    seq_id: str
    sequence: str
    length: int
    molecular_weight: float
    isoelectric_point: float
    charge_at_ph7: float
    aromaticity: float
    instability_index: float
    stable: bool
    gravy: float
    extinction_reduced: int
    extinction_cystines: int
    helix_fraction: float
    turn_fraction: float
    sheet_fraction: float
    composition_percent: dict[str, float]
    nonstandard_removed: int
    software: str = f"Biopython {Bio.__version__} (Bio.SeqUtils.ProtParam)"


def parse_input(text: str) -> list[tuple[str, str]]:
    text = (text or "").strip()
    if not text:
        raise ProteinError("No sequence provided.")
    if text.startswith(">"):
        recs = [(r.id, str(r.seq)) for r in SeqIO.parse(io.StringIO(text), "fasta")]
        if not recs:
            raise ProteinError("No FASTA records could be read.")
    else:
        recs = [("protein_1", text)]
    return [(rid, clean(s)) for rid, s in recs]


def clean(seq: str) -> str:
    seq = re.sub(r"[\s\d]", "", seq).upper().rstrip("*")
    if not seq:
        raise ProteinError("Sequence is empty.")
    bad = sorted(set(seq) - ALLOWED)
    if bad:
        raise ProteinError(f"Invalid amino-acid characters: {', '.join(bad)}")
    if set(seq) <= set("ACGTUN"):
        raise ProteinError("This looks like a nucleotide sequence — use DNA Analysis instead.")
    if len(seq) > MAX_LENGTH:
        raise ProteinError(f"Proteins longer than {MAX_LENGTH:,} residues are not supported.")
    return seq


def analyse(seq_id: str, seq: str) -> ProteinResult:
    standard = "".join(c for c in seq if c in STANDARD_AA)
    removed = len(seq) - len(standard)
    if len(standard) < 2:
        raise ProteinError("Need at least two standard amino acids to calculate properties.")
    pa = ProteinAnalysis(standard)
    helix, turn, sheet = pa.secondary_structure_fraction()
    ext_red, ext_cys = pa.molar_extinction_coefficient()
    # From raw counts: Biopython changed amino_acids_percent from fractions to percentages in 1.8x.
    counts = pa.count_amino_acids()
    comp = {aa: round(100 * c / len(standard), 2) for aa, c in sorted(counts.items())}
    ii = pa.instability_index()
    return ProteinResult(
        seq_id=seq_id,
        sequence=standard,
        length=len(standard),
        molecular_weight=round(pa.molecular_weight(), 2),
        isoelectric_point=round(pa.isoelectric_point(), 2),
        charge_at_ph7=round(pa.charge_at_pH(7.0), 2),
        aromaticity=round(pa.aromaticity(), 4),
        instability_index=round(ii, 2),
        stable=ii < 40,
        gravy=round(pa.gravy(), 3),
        extinction_reduced=ext_red,
        extinction_cystines=ext_cys,
        helix_fraction=round(helix, 3),
        turn_fraction=round(turn, 3),
        sheet_fraction=round(sheet, 3),
        composition_percent=comp,
        nonstandard_removed=removed,
    )


def hydropathy(seq: str, window: int = 9) -> tuple[list[int], list[float]]:
    """Kyte–Doolittle hydropathy profile (sliding window average)."""
    window = max(3, min(window, len(seq)))
    pa = ProteinAnalysis(seq)
    vals = pa.protein_scale(kd, window)
    xs = list(range(window // 2 + 1, window // 2 + 1 + len(vals)))
    return xs, [round(v, 3) for v in vals]


def summary_for_ai(r: ProteinResult) -> str:
    top = sorted(r.composition_percent.items(), key=lambda kv: kv[1], reverse=True)[:5]
    return "\n".join([
        f"Protein ID: {r.seq_id}; length {r.length} aa (non-standard residues removed: {r.nonstandard_removed})",
        f"Molecular weight: {r.molecular_weight} Da",
        f"Theoretical pI: {r.isoelectric_point}; net charge at pH 7: {r.charge_at_ph7}",
        f"Instability index: {r.instability_index} ({'stable' if r.stable else 'unstable'} by the <40 rule)",
        f"GRAVY: {r.gravy}; aromaticity: {r.aromaticity}",
        f"Extinction coefficient (M-1 cm-1, 280 nm): {r.extinction_reduced} reduced Cys / {r.extinction_cystines} cystines",
        f"Predicted secondary-structure propensity (helix/turn/sheet): {r.helix_fraction}/{r.turn_fraction}/{r.sheet_fraction}",
        f"Most abundant residues (%): {top}",
        f"Computed with {r.software}",
    ])
