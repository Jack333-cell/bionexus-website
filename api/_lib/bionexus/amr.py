"""Antimicrobial-resistance gene screening against the NCBI AMRFinderPlus reference protein database.

The reference data (NCBI Reference Gene Catalog, public domain) are bundled in data/amr_db.npz.
Search: a 3-mer prefilter picks candidate references, then each candidate is aligned to the query
with a Smith-Waterman local alignment (Biopython PairwiseAligner, BLOSUM62, gap open 11 / extend 1).
Identity and coverage are computed from those alignments. Point-mutation models (e.g. gyrA, parC)
and HMM-based detection used by the AMRFinderPlus program are not included.
"""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache

import numpy as np
from Bio import Align
from Bio.Align import substitution_matrices
from Bio.Seq import Seq

DATA = os.path.join(os.path.dirname(__file__), "data", "amr_db.npz")
AA = "ACDEFGHIKLMNPQRSTVWY"
IDX = {a: i for i, a in enumerate(AA)}
MAX_DNA = 300_000
MAX_PROTEIN = 5000
MIN_ORF_AA = 60


class AmrError(ValueError):
    pass


@lru_cache(maxsize=1)
def _db():
    z = np.load(DATA, allow_pickle=False)
    return {"indptr": z["indptr"], "indices": z["indices"].astype(np.int32), "seqs": str(z["seqs"]).split("\n"),
            "info": json.loads(str(z["info"])), "version": str(z["version"])}


@lru_cache(maxsize=1)
def _aligner():
    a = Align.PairwiseAligner()
    a.mode = "local"
    a.substitution_matrix = substitution_matrices.load("BLOSUM62")
    a.open_gap_score, a.extend_gap_score = -11, -1
    return a


def _kmers(seq: str) -> np.ndarray:
    codes = np.array([IDX.get(c, -1) for c in seq], dtype=np.int32)
    if len(codes) < 3:
        return np.array([], dtype=np.int32)
    k = codes[:-2] * 400 + codes[1:-1] * 20 + codes[2:]
    ok = (codes[:-2] >= 0) & (codes[1:-1] >= 0) & (codes[2:] >= 0)
    return np.unique(k[ok])


def _candidates(seq: str, top: int) -> list[int]:
    db = _db()
    ks = _kmers(seq)
    if not len(ks):
        return []
    hits = np.concatenate([db["indices"][db["indptr"][k]:db["indptr"][k + 1]] for k in ks])
    if not len(hits):
        return []
    counts = np.bincount(hits, minlength=len(db["seqs"]))
    lens = np.array([max(len(s) - 2, 1) for s in db["seqs"]]) if "lens" not in db else db["lens"]
    db["lens"] = lens
    # Shared 3-mers relative to the shorter sequence: favours true homologues of either length.
    score = counts / np.minimum(lens, len(ks))
    order = np.argsort(-score)[:top]
    return [int(i) for i in order if counts[i] >= 8]


def _align(q: str, r: str) -> dict:
    aln = _aligner().align(q, r)[0]
    ident = aligned = 0
    q_cov = r_cov = 0
    for (qs, qe), (rs, re_) in zip(*aln.aligned):
        seg = q[qs:qe], r[rs:re_]
        ident += sum(a == b for a, b in zip(*seg))
        q_cov += qe - qs
        r_cov += re_ - rs
    cols = aln.shape[1]
    (q0, q1), (r0, r1) = (aln.aligned[0][0][0], aln.aligned[0][-1][1]), (aln.aligned[1][0][0], aln.aligned[1][-1][1])
    return {"score": float(aln.score), "identity": ident / cols if cols else 0.0, "align_len": cols,
            "ref_coverage": r_cov / len(r), "query_start": int(q0) + 1, "query_end": int(q1),
            "ref_start": int(r0) + 1, "ref_end": int(r1)}


def _call(h: dict) -> str:
    if h["identity"] >= 0.999 and h["ref_coverage"] >= 0.999:
        return "Exact match"
    if h["identity"] >= 0.90 and h["ref_coverage"] >= 0.90:
        return "Close match"
    if h["ref_coverage"] >= 0.90:
        return "Homologue (lower identity)"
    return "Partial match"


def _search_protein(seq: str, label: str, offset_note: str = "", top: int = 25, keep: int = 5) -> list[dict]:
    db = _db()
    out = []
    for i in _candidates(seq, top):
        a = _align(seq, db["seqs"][i])
        if a["identity"] < 0.35 or a["ref_coverage"] < 0.40 or a["align_len"] < 40:
            continue
        info = db["info"][i]
        out.append({"query": label, "where": offset_note, **info, **{k: round(v, 4) if isinstance(v, float) else v for k, v in a.items()},
                    "ref_length": len(db["seqs"][i])})
    out.sort(key=lambda h: (-h["identity"] * h["ref_coverage"], -h["score"]))
    for h in out:
        h["call"] = _call(h)
    return out[:keep]


def _orfs(dna: str) -> list[tuple[str, str]]:
    orfs = []
    for strand, s in (("+", dna), ("-", str(Seq(dna).reverse_complement()))):
        for f in range(3):
            sub = s[f: f + (len(s) - f) // 3 * 3]
            prot = str(Seq(sub).translate())
            pos = 0
            for piece in prot.split("*"):
                m = piece.find("M")
                if m >= 0 and len(piece) - m >= MIN_ORF_AA:
                    aa_start = pos + m
                    nt_start = f + aa_start * 3
                    nt_end = nt_start + (len(piece) - m) * 3
                    if strand == "+":
                        where = f"{nt_start + 1}–{nt_end} (+)"
                    else:
                        where = f"{len(dna) - nt_end + 1}–{len(dna) - nt_start} (−)"
                    orfs.append((piece[m:], where))
                pos += len(piece) + 1
    return orfs


def screen(text: str) -> dict:
    records, cur = [], None
    for line in text.strip().splitlines():
        if line.startswith(">"):
            cur = [line[1:].strip()[:60] or f"seq{len(records) + 1}", []]
            records.append(cur)
        elif line.strip():
            if cur is None:
                cur = ["query", []]
                records.append(cur)
            cur[1].append(re.sub(r"[\s\d*]", "", line).upper())
    records = [(n, "".join(s)) for n, s in records if "".join(s)]
    if not records:
        raise AmrError("Paste a protein or DNA sequence (FASTA or plain).")
    if len(records) > 50:
        raise AmrError("Up to 50 sequences per screen.")
    hits, scanned = [], {"proteins": 0, "orfs": 0, "bases": 0}
    for name, s in records:
        if re.fullmatch(r"[ACGTUN]+", s):
            s = s.replace("U", "T")
            scanned["bases"] += len(s)
            if scanned["bases"] > MAX_DNA:
                raise AmrError(f"DNA input is limited to {MAX_DNA:,} bases in total.")
            orfs = _orfs(s)
            scanned["orfs"] += len(orfs)
            for prot, where in orfs:
                hits += _search_protein(prot, name, where, keep=2)
        else:
            if re.search(r"[^ACDEFGHIKLMNPQRSTVWYXBZUO]", s):
                raise AmrError(f"'{name}' contains characters that are not amino acids or nucleotides.")
            if len(s) > MAX_PROTEIN:
                raise AmrError(f"'{name}' is longer than {MAX_PROTEIN:,} amino acids.")
            scanned["proteins"] += 1
            hits += _search_protein(s, name)
    # One row per (query, region, gene family): keep the best reference.
    best = {}
    for h in hits:
        key = (h["query"], h["where"], h["family"])
        if key not in best or h["identity"] * h["ref_coverage"] > best[key]["identity"] * best[key]["ref_coverage"]:
            best[key] = h
    hits = sorted(best.values(), key=lambda h: (h["type"] != "AMR", -h["identity"] * h["ref_coverage"]))
    classes = {}
    for h in hits:
        if h["type"] == "AMR" and h["call"] in ("Exact match", "Close match"):
            classes.setdefault(h["class"], set()).add(h["gene"])
    return {"hits": hits, "scanned": scanned, "classes": {k: sorted(v) for k, v in sorted(classes.items())},
            "database": f"NCBI AMRFinderPlus database {_db()['version']}", "n_references": len(_db()["seqs"]),
            "method": "3-mer prefilter + Smith-Waterman local alignment (BLOSUM62, gaps 11/1); identity over the aligned columns, coverage of the reference protein."}


EXAMPLE = (">blaTEM-1 (E. coli, from GenBank)\nMSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRPEERFPMMSTFKVLLCGAVLSRIDAGQEQLGRRIHYSQNDLVEYSPVTEKHLTDGMTVRELCSAAITMSDNTAANLLLTTIGGPKELTAFLHNMGDHVTRLDRWEPELNEAIPNDERDTTMPVAMATTLRKLLTGELLTLASRQQLIDWMEADKVAGPLLRSALPAGWFIADKSGAGERGSRGIIAALGPDGKPSRIVVIYTTGSQATMDERNRQIAEIGASLIKHW")
