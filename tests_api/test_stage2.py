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


def test_amr_finds_bla_tem1_exactly():
    from bionexus import amr
    db = amr._db()
    i = next(k for k, x in enumerate(db["info"]) if x["gene"] == "blaTEM-1")
    res = amr.screen(f">q\n{db['seqs'][i]}")
    assert res["hits"][0]["gene"] == "blaTEM-1" and res["hits"][0]["call"] == "Exact match"
    assert "BETA-LACTAM" in res["classes"]


def test_amr_random_protein_has_no_hits():
    import random
    from bionexus import amr
    random.seed(7)
    assert amr.screen("".join(random.choice(amr.AA) for _ in range(400)))["hits"] == []


def test_vcf_stats_ti_tv():
    from bionexus import vcf
    samples, recs = vcf.parse("#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n1\t10\t.\tA\tG\t50\tPASS\t.\tGT\t0/1\n"
                              "1\t20\t.\tC\tA\t30\tPASS\t.\tGT\t1/1\n2\t5\t.\tAT\tA\t.\tLowQual\t.\tGT\t./.\n")
    st = vcf.stats(samples, recs)
    assert st["ti"] == 1 and st["tv"] == 1 and st["ti_tv"] == 1.0
    assert st["types"]["deletion"] == 1 and st["genotypes"]["S1"] == {"het": 1, "hom_alt": 1, "missing": 1}


def test_vcf_rejects_empty():
    from bionexus import vcf
    with pytest.raises(vcf.VcfError):
        vcf.parse("##fileformat=VCFv4.2\n")
