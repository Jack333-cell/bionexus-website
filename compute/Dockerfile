# BioNexus compute — container for Google Cloud Run (or a Hugging Face Docker Space).
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 HF_HOME=/home/user/.cache/huggingface BNX_DATA=/home/user/data OMP_NUM_THREADS=2
RUN useradd -m -u 1000 user && apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
WORKDIR /home/user/app
COPY requirements.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements.txt
USER user
# Bake the ESM-2 weights and the PBMC 3k example into the image so the Space starts quickly.
RUN python -c "from transformers import AutoTokenizer, EsmForMaskedLM as M; [ (AutoTokenizer.from_pretrained(n), M.from_pretrained(n)) for n in ('facebook/esm2_t33_650M_UR50D','facebook/esm2_t12_35M_UR50D') ]" \
 && mkdir -p /home/user/data && python -c "import scanpy as sc; sc.settings.datasetdir='/home/user/data'; sc.datasets.pbmc3k()"
COPY --chown=user . .
EXPOSE 7860
# Cloud Run passes $PORT; Hugging Face uses 7860.
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1 --timeout-keep-alive 75"]
