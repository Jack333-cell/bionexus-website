from fastapi.testclient import TestClient

import index
from bionexus import limits

client = TestClient(index.app)
INS = ("ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGC"
       "GGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAG"
       "GTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAA"
       "CAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG")


def test_health():
    r = client.get("/api/py/health")
    assert r.status_code == 200 and r.json()["ok"]


def test_dna():
    r = client.post("/api/py/dna", json={"text": ">ins\n" + INS})
    d = r.json()
    assert r.status_code == 200
    assert d["length"] == 333 and d["gc_percent"] == 64.56 and d["orfs"][0]["length_aa"] == 110
    assert d["label"] == "computed" and d["records"] == ["ins"] and len(d["gc_window"]["x"]) > 0


def test_dna_multi_fasta_record_choice():
    r = client.post("/api/py/dna", json={"text": ">a\nACGT\n>b\nGGGGCCCC", "record_id": "b"})
    assert r.json()["seq_id"] == "b" and r.json()["gc_percent"] == 100.0


def test_dna_bad_input_is_400():
    r = client.post("/api/py/dna", json={"text": "MKLQEFP"})
    assert r.status_code == 400 and "Invalid DNA" in r.json()["error"]


def test_protein():
    r = client.post("/api/py/protein", json={"text": "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN"})
    d = r.json()
    assert d["length"] == 110 and d["isoelectric_point"] == 5.22 and round(d["molecular_weight"]) == 11981
    assert d["hydropathy"]["window"] == 9


def test_explain_without_ai_key_is_503(monkeypatch):
    monkeypatch.setattr(index.ai, "available", lambda: False)
    r = client.post("/api/py/explain", json={"kind": "dna", "text": INS})
    assert r.status_code == 503


def test_ai_limit_returns_429(monkeypatch):
    monkeypatch.setattr(index.ai, "available", lambda: True)
    monkeypatch.setenv("AI_LIMIT_PER_HOUR", "1")
    monkeypatch.setattr(index.ai, "ask", lambda *a, **k: index.ai.AIResponse("hi", "m", "p"))
    limits._hits.clear()
    msgs = {"messages": [{"role": "user", "content": "hello"}]}
    assert client.post("/api/py/chat", json=msgs).status_code == 200
    r = client.post("/api/py/chat", json=msgs)
    assert r.status_code == 429 and "beta limit" in r.json()["error"]
    limits._hits.clear()


def test_report_pdf_and_md():
    item = {"title": "DNA — ins", "kind": "DNA analysis", "computed": "| a | b |\n|---|---|\n| GC | 64.56% |", "software": "Biopython"}
    r = client.post("/api/py/report", json={"items": [item]})
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    r = client.post("/api/py/report", json={"items": [item], "format": "md"})
    assert "Computed results" in r.text


def test_pubmed_live():
    r = client.get("/api/py/pubmed", params={"q": "preproinsulin", "n": 2})
    assert r.status_code == 200 and len(r.json()["papers"]) >= 1


def test_visualise_dna():
    seq = "ATGGCGCGCAAATTTGGGCCCAT" * 30
    r = client.post("/api/py/visualise", json={"text": seq, "kind": "dna", "window": 50})
    assert r.status_code == 200
    d = r.json()
    assert d["label"] == "computed" and d["length"] == len(seq)
    assert len(d["gc_window"]["x"]) == len(d["gc_window"]["y"]) > 0
    assert len(d["gc_skew"]["y"]) == len(d["gc_skew_cumulative"]["y"]) > 0
    assert abs(sum(c["value"] for c in d["composition"]) - 100) < 0.1
    assert len(d["dinucleotides"]) == 16


def test_visualise_protein():
    r = client.post("/api/py/visualise", json={"text": "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKT", "kind": "protein"})
    assert r.status_code == 200
    d = r.json()
    assert d["hydropathy"]["window"] == 9 and len(d["hydropathy"]["y"]) > 0
    assert len(d["charge_curve"]["x"]) == 57
    # charge falls as pH rises and crosses zero at the pI
    assert d["charge_curve"]["y"][0] > 0 > d["charge_curve"]["y"][-1]


def test_visualise_bad_input():
    r = client.post("/api/py/visualise", json={"text": "HELLO WORLD 123 !!", "kind": "dna"})
    assert r.status_code == 400 and "error" in r.json()


def _example():
    return client.get("/api/py/expression/example").text


def test_expression_example_finds_simulated_genes():
    body = {"text": _example(), "control": ["ctrl_1", "ctrl_2", "ctrl_3"], "treatment": ["treat_1", "treat_2", "treat_3"]}
    r = client.post("/api/py/expression", json=body)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["data_type_used"] == "log" and d["genes_total"] == 300
    # 15 genes were simulated up and 15 down; nearly all should be recovered
    assert 8 <= d["up"] <= 18 and 8 <= d["down"] <= 18
    c = d["columns"]
    assert len(c["gene"]) == 300 and c["p"][0] <= c["p"][1]
    assert len(d["heatmap"]["rows"]) > 0 and len(d["heatmap"]["samples"]) == 6


def test_expression_counts_and_validation():
    text = "gene,a1,a2,b1,b2\n" + "\n".join(f"G{i},{100+i},{110+i},{300+3*i},{320+3*i}" for i in range(50))
    d = client.post("/api/py/expression", json={"text": text, "control": ["a1", "a2"], "treatment": ["b1", "b2"]}).json()
    assert d["data_type_detected"] == "counts" and "CPM" in d["method"]
    bad = client.post("/api/py/expression", json={"text": text, "control": ["a1", "a2"], "treatment": ["a1", "b2"]})
    assert bad.status_code == 400 and "both groups" in bad.json()["error"]


def test_expression_scipy_matches_manual_welch():
    import numpy as np
    from scipy import stats
    text = "gene,c1,c2,c3,t1,t2,t3\nX,1,2,3,5,6,8\nY,2,2.5,3,2.2,2.7,3.1\n"
    d = client.post("/api/py/expression", json={"text": text, "control": ["c1", "c2", "c3"], "treatment": ["t1", "t2", "t3"], "data_type": "log"}).json()
    c = d["columns"]
    i = c["gene"].index("X")
    expected = stats.ttest_ind([5, 6, 8], [1, 2, 3], equal_var=False).pvalue
    assert abs(c["p"][i] - expected) / expected < 1e-3
    assert c["log2fc"][i] == round(np.mean([5, 6, 8]) - np.mean([1, 2, 3]), 3)


def test_blast_options_and_validation():
    o = client.get("/api/py/blast/options").json()
    assert o["blastp"]["default"] == "ebi:uniprotkb_swissprot" and o["blastn"]["query"] == "dna"
    bad = client.post("/api/py/blast", json={"text": "MKTAYIAKQRQISFVKSHFSRQ", "program": "blastn", "database": "ebi:em_cds_std_hum"})
    assert bad.status_code == 400 and "nucleotide" in bad.json()["error"].lower()
    wrongdb = client.post("/api/py/blast", json={"text": "MKTAYIAKQRQISFVKSHFSRQ", "program": "blastp", "database": "ebi:em_std_hum"})
    assert wrongdb.status_code == 400
    assert client.get("/api/py/blast/not-a-job!").status_code in (400, 404)


def test_deseq2_on_simulated_counts():
    import numpy as np
    rng = np.random.default_rng(3)
    mu = rng.gamma(0.8, 200, 400)
    lam = np.outer(mu, np.ones(6)); lam[:30, 3:] *= 6
    counts = rng.poisson(rng.gamma(20, lam / 20)).astype(int)
    text = "gene,c1,c2,c3,t1,t2,t3\n" + "\n".join(f"G{i}," + ",".join(map(str, row)) for i, row in enumerate(counts))
    r = client.post("/api/py/expression", json={"text": text, "control": ["c1", "c2", "c3"], "treatment": ["t1", "t2", "t3"], "method": "deseq2"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert "PyDESeq2" in d["software"] and d["up"] >= 15
    assert d["structure"]["explained"][0] > 0 and len(d["structure"]["pca"]) == 6


def test_deseq2_rejects_log_values():
    text = "gene,c1,c2,t1,t2\n" + "\n".join(f"G{i},1.5,2.5,3.5,4.5" for i in range(60))
    r = client.post("/api/py/expression", json={"text": text, "control": ["c1", "c2"], "treatment": ["t1", "t2"], "method": "deseq2"})
    assert r.status_code == 400 and "raw" in r.json()["error"].lower()


def test_phylo_tree_from_alignment():
    from bionexus import phylo
    aln = ">a\nMKTAYIAKQRQISFVKSHFSRQ\n>b\nMKTAYIAKQRQISFVKSHFSRE\n>c\nMKSAYIAKQRQLSFVKSHFSRE\n>d\nMRSAWIAKQRQLSFVKAHFSRE\n"
    r = phylo.build(aln, "protein", "nj", "poisson", 50)
    assert r["newick"].endswith(";") and len(r["layout"]["nodes"]) >= 4
    assert r["identity_matrix"][0][1] > 90 and "bootstrap" in r["method"]
    assert r["mega"].startswith("#mega")
    bad = client.post("/api/py/phylo/align", json={"fasta": ">a\nACGTACGTACGT\n>b\nACGTACGTACGA\n"})
    assert bad.status_code == 400
