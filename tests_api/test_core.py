import pytest
from Bio.Seq import Seq
from Bio.SeqUtils import gc_fraction

from bionexus import dna, protein, report

INS_CDS = ("ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGC"
           "GGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAG"
           "GTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAA"
           "CAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG")
PREPROINSULIN = "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN"


def test_parse_fasta_and_clean():
    recs = dna.parse_input(">a desc\nacg u\n12 tt\n>b\nGGCC")
    assert recs == [("a", "ACGTTT"), ("b", "GGCC")]


def test_rejects_protein_as_dna():
    with pytest.raises(dna.SequenceError):
        dna.parse_input("MKLQEFPL")


def test_insulin_cds():
    r = dna.analyse("ins", INS_CDS)
    assert r.length == 333
    assert r.gc_percent == round(100 * gc_fraction(INS_CDS), 2) == 64.56
    top = r.orfs[0]
    assert (top.strand, top.frame, top.start, top.end, top.length_aa) == ("+", 1, 1, 333, 110)
    assert top.protein == PREPROINSULIN


def test_reverse_strand_orf_coordinates():
    fwd = "CC" + "ATG" + "AAA" * 40 + "TAA" + "GG"
    rc = str(Seq(fwd).reverse_complement())
    r = dna.analyse("x", rc, min_orf_aa=30)
    top = r.orfs[0]
    assert top.strand == "-" and top.length_aa == 41
    # forward-strand coordinates of the ORF within the submitted (reverse-complemented) sequence
    assert str(Seq(rc[top.start - 1: top.end]).reverse_complement()).startswith("ATG")
    assert str(Seq(rc[top.start - 1: top.end]).reverse_complement()).endswith("TAA")


def test_tm_only_for_short_oligos():
    assert dna.analyse("p", "AGCGGATAACAATTTCACACAGGA").tm_celsius is not None
    assert dna.analyse("long", INS_CDS).tm_celsius is None


def test_protein_properties_match_biopython():
    from Bio.SeqUtils.ProtParam import ProteinAnalysis
    r = protein.analyse("ins", PREPROINSULIN)
    pa = ProteinAnalysis(PREPROINSULIN)
    assert r.length == 110
    assert r.molecular_weight == round(pa.molecular_weight(), 2)
    assert r.isoelectric_point == round(pa.isoelectric_point(), 2)
    assert abs(sum(r.composition_percent.values()) - 100) < 0.1


def test_protein_rejects_dna():
    with pytest.raises(protein.ProteinError):
        protein.parse_input("ACGTACGTACGT")


def test_report_keeps_sections_separate_and_pdf_renders():
    item = report.ReportItem("DNA — x", "DNA analysis", "| a | b |\n|---|---|\n| GC | 50% |",
                             software="Biopython", ai_text="It is 50 °C ≤ …", ai_model="test-model")
    md = report.to_markdown([item], "T")
    assert md.index("Computed results") < md.index("AI-generated explanation")
    pdf = report.to_pdf(md)
    assert pdf[:4] == b"%PDF" and len(pdf) > 1000
