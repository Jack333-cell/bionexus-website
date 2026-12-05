---
title: BioNexus Compute
emoji: 🧬
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
license: mit
short_description: Single-cell, ESM-2 and BioNexus models for bionexus.co.ke
---

# BioNexus compute service (optional, not deployed)

> Not used by the live site: Hugging Face now requires a paid plan for Docker Spaces. Single-cell runs on the Vercel API
> and the AI models run in the browser (ONNX Runtime Web). This folder holds the training scripts and trained models,
> and a container that can be deployed later (e.g. Cloud Run or a Hugging Face PRO Space) for larger jobs.

Backend for the heavier tools on [bionexus.co.ke](https://bionexus.co.ke):

| Endpoint | What it runs |
|---|---|
| `POST /singlecell` | Scanpy workflow (QC → normalise → HVG → PCA → UMAP → Leiden → Wilcoxon markers) + BioNexus PBMC cell-type model |
| `POST /esm/scan` | ESM-2 650M zero-shot mutational scan and variant scores (Meier et al. 2021) |
| `POST /predict/localisation` | BioNexus protein localisation model (ESM-2 35M embeddings + logistic regression) |
| `POST /predict/dna` | BioNexus DNA CNNs (promoter, coding vs intergenic), trained on Genomic Benchmarks |
| `GET /models` | Evaluation metrics of every BioNexus model |
| `GET /jobs/{id}` | Status/result of long jobs |

Training scripts are in `training/`; the metrics in `models/*.json` come from held-out test data.
Model licences: ESM-2 (MIT). Data: 10x Genomics PBMC 3k (CC BY 4.0), Genomic Benchmarks (CC BY 4.0), UniProtKB (CC BY 4.0).
