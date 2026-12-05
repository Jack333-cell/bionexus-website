"""ESM-2 protein language model (Lin et al. 2023, Science; MIT licence) via Hugging Face transformers.

* Zero-shot mutational scan: for every position, log P(mutant) − log P(wild type) from the model's
  output distribution on the unmasked sequence ("wild-type marginals", Meier et al. 2021, NeurIPS).
  Negative scores = the substitution looks less natural to the model (often damaging).
* Scoring listed variants with "masked marginals": the position is masked and the two residues compared.
* Mean-pooled embeddings (per-protein vectors) for downstream models, e.g. BioNexus localisation.
"""
from __future__ import annotations

import os
import re
import threading
from functools import lru_cache

import numpy as np
import torch

AA = "ACDEFGHIKLMNPQRSTVWY"
SCAN_MODEL = os.environ.get("ESM_SCAN_MODEL", "facebook/esm2_t33_650M_UR50D")
EMBED_MODEL = os.environ.get("ESM_EMBED_MODEL", "facebook/esm2_t12_35M_UR50D")
MAX_LEN = 1022
_lock = threading.Lock()
torch.set_num_threads(max(1, os.cpu_count() or 1))


class EsmError(ValueError):
    pass


@lru_cache(maxsize=2)
def _load(name: str):
    from transformers import AutoTokenizer, EsmForMaskedLM
    tok = AutoTokenizer.from_pretrained(name)
    model = EsmForMaskedLM.from_pretrained(name).eval()
    return tok, model


def clean(seq: str) -> str:
    s = re.sub(r"^>.*$", "", seq.strip(), flags=re.M)
    s = re.sub(r"[\s\d*]", "", s).upper()
    if len(s) < 10:
        raise EsmError("Paste a protein sequence of at least 10 amino acids.")
    if re.search(r"[^ACDEFGHIKLMNPQRSTVWYXBZUO]", s):
        raise EsmError("Only amino-acid letters are allowed.")
    if set(s) <= set("ACGTUN"):
        raise EsmError("That looks like DNA. ESM-2 needs a protein sequence.")
    if len(s) > MAX_LEN:
        raise EsmError(f"ESM-2 reads up to {MAX_LEN} residues at once. Paste a domain or fragment.")
    return s


@torch.no_grad()
def scan(seq: str) -> dict:
    s = clean(seq)
    tok, model = _load(SCAN_MODEL)
    with _lock:
        enc = tok(s, return_tensors="pt")
        logp = torch.log_softmax(model(**enc).logits[0, 1:-1], dim=-1)  # drop <cls>/<eos>
    aa_ids = [tok.convert_tokens_to_ids(a) for a in AA]
    lp = logp[:, aa_ids].numpy()  # L × 20
    wt_idx = np.array([AA.index(c) if c in AA else -1 for c in s])
    wt_lp = np.array([lp[i, j] if j >= 0 else np.nan for i, j in enumerate(wt_idx)])
    llr = lp - wt_lp[:, None]
    sensitivity = np.nanmean(np.where(np.arange(20)[None, :] == wt_idx[:, None], np.nan, llr), axis=1)
    return {"sequence": s, "length": len(s), "amino_acids": list(AA), "llr": np.round(llr, 3).tolist(),
            "position_sensitivity": np.round(sensitivity, 3).tolist(), "wt_logprob": np.round(wt_lp, 3).tolist(),
            "mean_wt_logprob": round(float(np.nanmean(wt_lp)), 4), "model": SCAN_MODEL,
            "method": "Wild-type marginal log-likelihood ratio, log P(mut) − log P(wt) (Meier et al. 2021)."}


MUT_RE = re.compile(r"^([ACDEFGHIKLMNPQRSTVWY])(\d+)([ACDEFGHIKLMNPQRSTVWY])$")


@torch.no_grad()
def score_variants(seq: str, variants: list[str], offset: int = 1) -> list[dict]:
    s = clean(seq)
    tok, model = _load(SCAN_MODEL)
    out = []
    for v in variants[:50]:
        m = MUT_RE.match(v.strip().upper())
        if not m:
            out.append({"variant": v, "error": "Use the form R175H"})
            continue
        wt, pos, mt = m.group(1), int(m.group(2)) - offset + 1, m.group(3)
        if not 1 <= pos <= len(s) or s[pos - 1] != wt:
            out.append({"variant": v, "error": f"Position {m.group(2)} is {s[pos - 1] if 1 <= pos <= len(s) else 'outside the sequence'}, not {wt}"})
            continue
        enc = tok(s, return_tensors="pt")
        enc["input_ids"][0, pos] = tok.mask_token_id  # +1 for <cls> and −1 for 1-based cancel out
        with _lock:
            lp = torch.log_softmax(model(**enc).logits[0, pos], dim=-1)
        score = float(lp[tok.convert_tokens_to_ids(mt)] - lp[tok.convert_tokens_to_ids(wt)])
        out.append({"variant": v.upper(), "masked_marginal_llr": round(score, 3)})
    return out


@torch.no_grad()
def embed(seqs: list[str], model_name: str = EMBED_MODEL) -> np.ndarray:
    tok, model = _load(model_name)
    vecs = []
    for s in seqs:
        s = s[:MAX_LEN]
        enc = tok(s, return_tensors="pt")
        with _lock:
            h = model.esm(**enc).last_hidden_state[0, 1:-1]
        vecs.append(h.mean(0).numpy())
    return np.vstack(vecs)
