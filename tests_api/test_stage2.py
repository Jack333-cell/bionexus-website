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


def test_microbiome_example_runs_and_permanova_detects_separation():
    import numpy as np
    import pandas as pd
    from bionexus import microbiome as m
    t, md = m.example()
    r = m.analyse(t, md, "dx")
    assert r["n_samples"] == 120 and r["taxa"]["rank"] == "genus" and len(r["alpha"]) == 120 - len(r["dropped"])
    rng = np.random.default_rng(0)
    a, b = rng.poisson(50, (10, 30)), rng.poisson(50, (10, 30))
    b[:, :10] += 200
    tab = pd.DataFrame(np.vstack([a, b]).T, columns=[f"s{i}" for i in range(20)], index=[f"f{i}" for i in range(30)])
    tab.index.name = "#OTU ID"
    meta = "sample-id\tg\n" + "\n".join(f"s{i}\t{'A' if i < 10 else 'B'}" for i in range(20))
    res = m.analyse(tab.to_csv(sep="\t"), meta, "g")
    assert res["permanova"]["bray_curtis"]["p_value"] <= 0.01


def test_microbiome_alpha_values():
    import pandas as pd
    from bionexus import microbiome as m
    a = m.alpha(pd.DataFrame([[5, 5, 0, 0], [1, 1, 1, 1]], index=["x", "y"]))
    assert a.loc["x", "observed_features"] == 2 and abs(a.loc["x", "shannon"] - 1.0) < 1e-9
    assert abs(a.loc["y", "shannon"] - 2.0) < 1e-9 and abs(a.loc["y", "simpson"] - 0.75) < 1e-9 and a.loc["y", "chao1"] == 10


def test_singlecell_pipeline_on_synthetic_counts():
    import numpy as np
    from scipy import sparse
    from bionexus import singlecell as s
    rng = np.random.default_rng(0)
    n_genes, per = 400, 80
    base = rng.gamma(0.3, 1.0, n_genes)
    blocks = []
    for k in range(3):
        mu = base.copy()
        mu[k * 40:(k + 1) * 40] *= 25  # each group has its own marker genes
        blocks.append(rng.poisson(mu * 3, (per, n_genes)))
    x = sparse.csr_matrix(np.vstack(blocks).astype(np.float32))
    genes = [f"G{i}" for i in range(n_genes)]
    r = s.run(s.Counts(x, [f"c{i}" for i in range(3 * per)], genes), min_genes=10, n_hvg=200, n_pcs=10, resolution=0.5, predict=False)
    assert r["n_clusters"] >= 3
    truth = np.repeat([0, 1, 2], per)
    clusters = np.array(r["cells"]["cluster"]).astype(int)
    from sklearn.metrics import adjusted_rand_score
    assert adjusted_rand_score(truth, clusters) > 0.8
    top = {m["cluster"]: m["gene"] for m in r["markers"][::10]}
    assert all(int(g[1:]) < 120 for g in top.values())
