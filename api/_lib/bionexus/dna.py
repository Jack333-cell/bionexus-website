"""DNA sequence analysis — every value is computed with Biopython."""
from __future__ import annotations

import io
import re
from dataclasses import dataclass, field

import Bio
from Bio import SeqIO
from Bio.Seq import Seq
from Bio.SeqUtils import MeltingTemp as mt
from Bio.SeqUtils import gc_fraction, molecular_weight

IUPAC_DNA = set("ACGTRYSWKMBDHVN")
MAX_LENGTH = 500_000


class SequenceError(ValueError):
    """Input is not a usable nucleotide sequence."""


@dataclass
class ORF:
    strand: str        # "+" or "-"
    frame: int         # 1..3 on that strand
    start: int         # 1-based coordinates on the forward strand
    end: int
    length_aa: int     # excluding the stop codon
    protein: str


@dataclass
class DNAResult:
    seq_id: str
    sequence: str
    length: int
    counts: dict[str, int]
    ambiguous_bases: int
    gc_percent: float
    mw_ssdna: float | None
    mw_dsdna: float | None
    tm_celsius: float | None
    tm_method: str
    reverse_complement: str
    translations: dict[str, str]
    orfs: list[ORF] = field(default_factory=list)
    genetic_code: int = 1
    software: str = f"Biopython {Bio.__version__}"


def parse_input(text: str) -> list[tuple[str, str]]:
    """Raw sequence or (multi-)FASTA -> [(id, cleaned sequence)]."""
    text = (text or "").strip()
    if not text:
        raise SequenceError("No sequence provided.")
    if text.startswith(">"):
        records = [(r.id, str(r.seq)) for r in SeqIO.parse(io.StringIO(text), "fasta")]
        if not records:
            raise SequenceError("No FASTA records could be read.")
    else:
        records = [("sequence_1", text)]
    return [(rid, clean_sequence(s)) for rid, s in records]


def clean_sequence(seq: str) -> str:
    seq = re.sub(r"[\s\d]", "", seq).upper().replace("U", "T")
    if not seq:
        raise SequenceError("Sequence is empty after removing spaces and numbers.")
    bad = sorted(set(seq) - IUPAC_DNA)
    if bad:
        raise SequenceError(
            f"Invalid DNA characters: {', '.join(bad)}. If this is a protein, use Protein Analysis."
        )
    if len(seq) > MAX_LENGTH:
        raise SequenceError(f"Sequences longer than {MAX_LENGTH:,} nt are not supported yet.")
    return seq


def find_orfs(seq: str, min_aa: int = 30, table: int = 1) -> list[ORF]:
    """ATG-initiated ORFs ending in a stop codon, on both strands, all frames."""
    n = len(seq)
    out: list[ORF] = []
    for strand, s in (("+", Seq(seq)), ("-", Seq(seq).reverse_complement())):
        for f in range(3):
            usable = (n - f) // 3 * 3
            prot = str(s[f: f + usable].translate(table=table))
            start_aa = None
            for i, aa in enumerate(prot):
                if start_aa is None and aa == "M":
                    start_aa = i
                elif start_aa is not None and aa == "*":
                    length = i - start_aa
                    if length >= min_aa:
                        s0 = f + start_aa * 3          # 0-based start on this strand
                        e0 = f + i * 3 + 3             # exclusive end, includes stop
                        if strand == "+":
                            start, end = s0 + 1, e0
                        else:
                            start, end = n - e0 + 1, n - s0
                        out.append(ORF(strand, f + 1, start, end, length, prot[start_aa:i]))
                    start_aa = None
    return sorted(out, key=lambda o: o.length_aa, reverse=True)


def gc_window(seq: str, window: int = 100) -> tuple[list[int], list[float]]:
    window = max(10, min(window, len(seq)))
    step = max(1, window // 4)
    xs, ys = [], []
    for i in range(0, len(seq) - window + 1, step):
        xs.append(i + window // 2 + 1)
        ys.append(round(100 * gc_fraction(seq[i: i + window], ambiguous="ignore"), 2))
    return xs, ys


def analyse(seq_id: str, seq: str, min_orf_aa: int = 30, table: int = 1) -> DNAResult:
    counts = {b: seq.count(b) for b in "ACGT"}
    ambiguous = len(seq) - sum(counts.values())
    gc = 100 * gc_fraction(seq, ambiguous="ignore")

    mw_ss = mw_ds = None
    if ambiguous == 0:
        mw_ss = round(molecular_weight(Seq(seq), seq_type="DNA"), 2)
        mw_ds = round(molecular_weight(Seq(seq), seq_type="DNA", double_stranded=True), 2)

    tm, tm_method = None, "Not calculated: only for unambiguous oligos ≤ 60 nt."
    if ambiguous == 0 and len(seq) <= 60:
        tm = round(mt.Tm_NN(seq), 2)
        tm_method = "Nearest-neighbour (Biopython Tm_NN; SantaLucia & Hicks 2004 table; 50 mM Na+, 25 nM oligo)"

    s = Seq(seq)
    rc = s.reverse_complement()
    translations = {}
    for label, strand in (("+", s), ("-", rc)):
        for f in range(3):
            usable = (len(seq) - f) // 3 * 3
            translations[f"{label}{f + 1}"] = str(strand[f: f + usable].translate(table=table))

    return DNAResult(
        seq_id=seq_id,
        sequence=seq,
        length=len(seq),
        counts=counts,
        ambiguous_bases=ambiguous,
        gc_percent=round(gc, 2),
        mw_ssdna=mw_ss,
        mw_dsdna=mw_ds,
        tm_celsius=tm,
        tm_method=tm_method,
        reverse_complement=str(rc),
        translations=translations,
        orfs=find_orfs(seq, min_orf_aa, table),
        genetic_code=table,
    )


def summary_for_ai(r: DNAResult) -> str:
    """Compact, factual description of computed results — the only input the AI sees."""
    top = r.orfs[0] if r.orfs else None
    lines = [
        f"Sequence ID: {r.seq_id}",
        f"Length: {r.length} nt; ambiguous bases: {r.ambiguous_bases}",
        f"Base counts: {r.counts}",
        f"GC content: {r.gc_percent}%",
        f"Melting temperature: {r.tm_celsius} °C ({r.tm_method})" if r.tm_celsius else f"Tm: {r.tm_method}",
        f"Molecular weight (ssDNA): {r.mw_ssdna} Da" if r.mw_ssdna else "Molecular weight: not calculated (ambiguous bases)",
        f"ORFs ≥ threshold found: {len(r.orfs)}",
    ]
    if top:
        lines.append(
            f"Longest ORF: strand {top.strand}, frame {top.frame}, {top.start}-{top.end}, "
            f"{top.length_aa} aa; protein starts {top.protein[:30]}…"
        )
    lines.append(f"Genetic code table: {r.genetic_code}; computed with {r.software}")
    return "\n".join(lines)
