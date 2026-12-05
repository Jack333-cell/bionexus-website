"""Input checks for the Stage 2 lookups (no network needed)."""
import pytest

from bionexus import dbs2
from bionexus.dbs import LookupError_


@pytest.mark.parametrize("q", ["hello", "BRCA1", "17-abc"])
def test_vep_rejects_non_variants(q):
    with pytest.raises(LookupError_):
        dbs2.ensembl_vep(q)


def test_vep_region_pattern():
    assert dbs2.VEP_RE_REGION.match("11:5227002:T:A")
    assert dbs2.VEP_RE_REGION.match("chrX 100 G>C")


def test_reactome_bad_id():
    with pytest.raises(LookupError_):
        dbs2.reactome_pathway("not-an-id")


@pytest.mark.parametrize("seq,msg", [("MKT", "at least 10"), ("ACGTACGTACGTACGTACGT", "DNA"), ("MKTAYIAKQR!!JJ", "protein sequence")])
def test_interproscan_input_checks(seq, msg):
    with pytest.raises(LookupError_, match=msg):
        dbs2.interproscan_submit(seq, "test@example.org")


def test_interproscan_job_id_checked():
    with pytest.raises(LookupError_):
        dbs2.interproscan_status("../../etc/passwd")
