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
