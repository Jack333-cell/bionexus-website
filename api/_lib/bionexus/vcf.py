"""VCF summary statistics and variant annotation.

Statistics are computed by BioNexus from the VCF records (the same measures reported by
GATK VariantEval / bcftools stats: variant types, transition/transversion ratio, genotype counts,
indel lengths, FILTER and QUAL summaries). Annotation sends up to 200 variants to the Ensembl
Variant Effect Predictor REST service (GRCh38).
"""
from __future__ import annotations

import gzip
import io
import os
import re
from collections import Counter

import requests

from .dbs import UA

MAX_BYTES = 8 * 1024 * 1024
MAX_RECORDS = 50_000
MAX_ANNOTATE = 200
TRANSITIONS = {("A", "G"), ("G", "A"), ("C", "T"), ("T", "C")}
EXAMPLE = os.path.join(os.path.dirname(__file__), "data", "example.vcf")
CHROM_ORDER = {**{str(i): i for i in range(1, 23)}, "X": 23, "Y": 24, "MT": 25, "M": 25}


class VcfError(ValueError):
    pass


def read_bytes(raw: bytes) -> str:
    if len(raw) > MAX_BYTES:
        raise VcfError("The VCF is larger than 8 MB. Filter it to a region or gene panel first (e.g. bcftools view -R).")
    if raw[:2] == b"\x1f\x8b":
        try:
            raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read(MAX_BYTES * 6)
        except OSError:
            raise VcfError("That .gz file couldn't be decompressed.")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def parse(text: str) -> tuple[list[str], list[dict]]:
    samples: list[str] = []
    recs: list[dict] = []
    saw_header = False
    for line in text.splitlines():
        if not line.strip() or line.startswith("##"):
            continue
        if line.startswith("#CHROM"):
            cols = line.lstrip("#").split("\t")
            if len(cols) < 8:
                raise VcfError("The #CHROM header line needs at least 8 tab-separated columns.")
            samples = cols[9:]
            saw_header = True
            continue
        f = line.split("\t")
        if len(f) < 8:
            f = line.split()
        if len(f) < 5:
            raise VcfError(f"Couldn't read this line as VCF: {line[:80]}")
        try:
            pos = int(f[1])
        except ValueError:
            raise VcfError(f"POS must be a number: {line[:80]}")
        recs.append({"chrom": f[0].removeprefix("chr"), "pos": pos, "id": f[2] if len(f) > 2 else ".", "ref": f[3].upper(),
                     "alt": f[4].upper().split(","), "qual": f[5] if len(f) > 5 else ".", "filter": f[6] if len(f) > 6 else ".",
                     "fmt": f[8].split(":") if len(f) > 8 else [], "gts": f[9:]})
        if len(recs) > MAX_RECORDS:
            raise VcfError(f"More than {MAX_RECORDS:,} records. Filter the VCF to a region or gene panel first.")
    if not recs:
        raise VcfError("No variant records found. Paste or upload a VCF (with or without the ## header).")
    if not saw_header:
        samples = []
    return samples, recs


def _kind(ref: str, alt: str) -> str:
    if alt in (".", "*") or alt.startswith("<"):
        return "symbolic"
    if len(ref) == 1 and len(alt) == 1:
        return "SNV"
    if len(ref) == len(alt):
        return "MNV"
    return "insertion" if len(alt) > len(ref) else "deletion"


def stats(samples: list[str], recs: list[dict]) -> dict:
    kinds, chrom, filt, indel_len, sub = Counter(), Counter(), Counter(), Counter(), Counter()
    ti = tv = multi = 0
    quals = []
    per_sample = {s: Counter() for s in samples}
    for r in recs:
        chrom[r["chrom"]] += 1
        filt[r["filter"] or "."] += 1
        if len(r["alt"]) > 1:
            multi += 1
        try:
            quals.append(float(r["qual"]))
        except ValueError:
            pass
        for a in r["alt"]:
            k = _kind(r["ref"], a)
            kinds[k] += 1
            if k == "SNV":
                sub[f"{r['ref']}>{a}"] += 1
                if (r["ref"], a) in TRANSITIONS:
                    ti += 1
                else:
                    tv += 1
            elif k in ("insertion", "deletion"):
                indel_len[len(a) - len(r["ref"])] += 1
        if samples and "GT" in r["fmt"]:
            gi = r["fmt"].index("GT")
            for s, g in zip(samples, r["gts"]):
                gt = g.split(":")[gi] if gi < len(g.split(":")) else "."
                alleles = re.split(r"[/|]", gt)
                if any(a == "." for a in alleles):
                    per_sample[s]["missing"] += 1
                elif all(a == "0" for a in alleles):
                    per_sample[s]["hom_ref"] += 1
                elif len(set(alleles)) == 1:
                    per_sample[s]["hom_alt"] += 1
                else:
                    per_sample[s]["het"] += 1
    q = sorted(quals)
    return {
        "records": len(recs), "samples": samples, "types": dict(kinds), "multiallelic": multi,
        "ti": ti, "tv": tv, "ti_tv": round(ti / tv, 3) if tv else None,
        "substitutions": dict(sorted(sub.items())), "indel_lengths": {str(k): v for k, v in sorted(indel_len.items())},
        "per_chromosome": dict(sorted(chrom.items(), key=lambda kv: (CHROM_ORDER.get(kv[0], 99), kv[0]))),
        "filters": dict(filt.most_common()),
        "qual": {"n": len(q), "min": q[0], "median": q[len(q) // 2], "max": q[-1]} if q else None,
        "genotypes": {s: dict(c) for s, c in per_sample.items()},
    }


def annotate(recs: list[dict]) -> list[dict]:
    lines = []
    for r in recs[:MAX_ANNOTATE]:
        alts = [a for a in r["alt"] if not a.startswith("<") and a not in (".", "*")]
        if alts:
            lines.append(f"{r['chrom']} {r['pos']} {r['id'] if r['id'] != '.' else '.'} {r['ref']} {','.join(alts)} . . .")
    if not lines:
        return []
    try:
        res = requests.post("https://rest.ensembl.org/vep/homo_sapiens/region",
                            json={"variants": lines, "canonical": 1, "hgvs": 1, "mane": 1, "sift": "b", "polyphen": "b"},
                            headers={**UA, "Accept": "application/json", "Content-Type": "application/json"}, timeout=120)
    except requests.RequestException:
        raise VcfError("Ensembl VEP didn't respond. The statistics are still shown; try annotation again later.")
    if res.status_code != 200:
        try:
            msg = res.json().get("error", "")
        except ValueError:
            msg = res.text[:200]
        raise VcfError(f"Ensembl VEP rejected the variants: {msg[:300]}")
    out = []
    rank = {"HIGH": 0, "MODERATE": 1, "LOW": 2, "MODIFIER": 3}
    for v in res.json():
        tcs = v.get("transcript_consequences") or []
        best = sorted(tcs, key=lambda t: (not t.get("canonical"), rank.get(t.get("impact"), 4)))
        t = best[0] if best else {}
        clin = sorted({s for c in v.get("colocated_variants", []) for s in c.get("clin_sig", [])})
        known = [c.get("id") for c in v.get("colocated_variants", []) if str(c.get("id", "")).startswith("rs")]
        out.append({"input": v.get("input", ""), "location": f"{v.get('seq_region_name')}:{v.get('start')}", "alleles": v.get("allele_string", ""),
                    "most_severe": v.get("most_severe_consequence", ""), "gene": t.get("gene_symbol", ""), "impact": t.get("impact", ""),
                    "hgvsc": (t.get("hgvsc") or "").split(":")[-1], "hgvsp": (t.get("hgvsp") or "").split(":")[-1],
                    "sift": t.get("sift_prediction", ""), "polyphen": t.get("polyphen_prediction", ""),
                    "known": known[:3], "clin_sig": [c.replace("_", " ") for c in clin]})
    return out


def gatk_script(sample: str = "sample1", reference: str = "Homo_sapiens_assembly38.fasta") -> str:
    """GATK4 germline short-variant Best Practices commands, for the user's own computer or cluster."""
    s = re.sub(r"[^A-Za-z0-9_.-]", "_", sample) or "sample1"
    return f"""#!/usr/bin/env bash
# GATK4 germline short variants (Best Practices outline) — generated by BioNexus.
# Run on your own machine/HPC with GATK >= 4.5, BWA-MEM2 and samtools installed.
set -euo pipefail
REF={reference}
SAMPLE={s}
# 1. Align and sort
bwa-mem2 mem -t 8 -R "@RG\\tID:$SAMPLE\\tSM:$SAMPLE\\tPL:ILLUMINA" $REF ${{SAMPLE}}_R1.fastq.gz ${{SAMPLE}}_R2.fastq.gz \\
  | samtools sort -@4 -o $SAMPLE.sorted.bam -
# 2. Mark duplicates
gatk MarkDuplicates -I $SAMPLE.sorted.bam -O $SAMPLE.dedup.bam -M $SAMPLE.dup_metrics.txt
samtools index $SAMPLE.dedup.bam
# 3. Base quality score recalibration
gatk BaseRecalibrator -I $SAMPLE.dedup.bam -R $REF --known-sites Homo_sapiens_assembly38.dbsnp138.vcf \\
  --known-sites Mills_and_1000G_gold_standard.indels.hg38.vcf.gz -O $SAMPLE.recal.table
gatk ApplyBQSR -I $SAMPLE.dedup.bam -R $REF --bqsr-recal-file $SAMPLE.recal.table -O $SAMPLE.bqsr.bam
# 4. Call variants (GVCF mode) and genotype
gatk HaplotypeCaller -R $REF -I $SAMPLE.bqsr.bam -O $SAMPLE.g.vcf.gz -ERC GVCF
gatk GenotypeGVCFs -R $REF -V $SAMPLE.g.vcf.gz -O $SAMPLE.vcf.gz
# 5. Hard filters (use VQSR instead for large cohorts)
gatk SelectVariants -V $SAMPLE.vcf.gz -select-type SNP -O $SAMPLE.snps.vcf.gz
gatk VariantFiltration -V $SAMPLE.snps.vcf.gz -O $SAMPLE.snps.filtered.vcf.gz \\
  -filter "QD < 2.0" --filter-name QD2 -filter "FS > 60.0" --filter-name FS60 -filter "MQ < 40.0" --filter-name MQ40 \\
  -filter "SOR > 3.0" --filter-name SOR3 -filter "MQRankSum < -12.5" --filter-name MQRankSum-12.5 \\
  -filter "ReadPosRankSum < -8.0" --filter-name ReadPosRankSum-8
gatk SelectVariants -V $SAMPLE.vcf.gz -select-type INDEL -O $SAMPLE.indels.vcf.gz
gatk VariantFiltration -V $SAMPLE.indels.vcf.gz -O $SAMPLE.indels.filtered.vcf.gz \\
  -filter "QD < 2.0" --filter-name QD2 -filter "FS > 200.0" --filter-name FS200 -filter "SOR > 10.0" --filter-name SOR10 \\
  -filter "ReadPosRankSum < -20.0" --filter-name ReadPosRankSum-20
gatk MergeVcfs -I $SAMPLE.snps.filtered.vcf.gz -I $SAMPLE.indels.filtered.vcf.gz -O $SAMPLE.filtered.vcf.gz
# 6. Upload $SAMPLE.filtered.vcf.gz (or a region of it) to BioNexus → Variants for statistics and VEP annotation.
"""
