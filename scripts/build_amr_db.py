"""Build BioNexus's compact copy of the NCBI AMRFinderPlus protein database (public domain).

Usage: python scripts/build_amr_db.py AMRProt.fa ReferenceGeneCatalog.txt version.txt
Writes api/_lib/bionexus/data/amr_db.npz: sequences, metadata and a 3-mer index for fast prefiltering.
Point-mutation reference proteins (wild-type genes such as gyrA) are left out: they need mutation calling.
"""
import csv, json, sys
import numpy as np

AA = "ACDEFGHIKLMNPQRSTVWY"
IDX = {a: i for i, a in enumerate(AA)}


def kmers(seq: str) -> np.ndarray:
    codes = [IDX.get(c, -1) for c in seq]
    out = set()
    for i in range(len(codes) - 2):
        a, b, c = codes[i:i + 3]
        if a >= 0 and b >= 0 and c >= 0:
            out.add(a * 400 + b * 20 + c)
    return np.fromiter(out, dtype=np.int16)


def main(fa, cat, ver):
    meta = {}
    for r in csv.DictReader(open(cat), delimiter="\t"):
        for k in ("genbank_protein_accession", "refseq_protein_accession"):
            if r[k]:
                meta[r[k]] = r
    recs, cur = [], None
    for line in open(fa):
        if line.startswith(">"):
            h = line[1:].strip().split("|")
            cur = [h, []]
            recs.append(cur)
        else:
            cur[1].append(line.strip())
    seqs, info = [], []
    for h, s in recs:
        if h[5] == "mutation" or h[0] not in meta:
            continue
        m = meta[h[0]]
        seqs.append("".join(s).upper().rstrip("*"))
        info.append({"acc": h[0], "gene": h[3] or m["allele"] or m["gene_family"], "family": m["gene_family"], "product": m["product_name"],
                     "type": m["type"], "subtype": m["subtype"], "class": m["class"], "subclass": m["subclass"], "scope": m["scope"],
                     "refseq": m["refseq_protein_accession"], "pubmed": m["pubmed_reference"]})
    postings = [[] for _ in range(8000)]
    for i, s in enumerate(seqs):
        for k in kmers(s):
            postings[k].append(i)
    indptr = np.zeros(8001, dtype=np.int32)
    indptr[1:] = np.cumsum([len(p) for p in postings])
    indices = np.concatenate([np.array(p, dtype=np.int16) for p in postings])
    np.savez_compressed("api/_lib/bionexus/data/amr_db.npz", indptr=indptr, indices=indices,
                        seqs=np.array("\n".join(seqs)), info=np.array(json.dumps(info)), version=np.array(open(ver).read().strip()))
    print(len(seqs), "proteins; index entries", len(indices))


if __name__ == "__main__":
    main(*sys.argv[1:4])
