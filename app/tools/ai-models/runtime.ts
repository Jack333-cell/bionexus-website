// In-browser inference with ONNX Runtime Web: the models run on the visitor's own device (no server cost).
import type * as OrtNS from "onnxruntime-web";

const ORT_VERSION = "1.31.1";
export const ESM150_URL = "https://huggingface.co/Xenova/esm2_t30_150M_UR50D/resolve/main/onnx/model_quantized.onnx"; // MIT (Meta AI), ONNX by Xenova
export const ESM35_EMBED_URL = "/models/esm2_35M_embed_int8.onnx";
export const AA = "ACDEFGHIKLMNPQRSTVWY";

let ortP: Promise<typeof OrtNS> | null = null;
async function ort() {
  if (!ortP) {
    ortP = import("onnxruntime-web").then((m) => {
      const o = (m as unknown as { default?: typeof OrtNS }).default ?? (m as unknown as typeof OrtNS);
      o.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
      o.env.wasm.numThreads = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      return o;
    });
  }
  return ortP;
}

const sessions = new Map<string, Promise<OrtNS.InferenceSession>>();
/** Download (with progress) and open a model once per page. */
export async function session(url: string, onProgress?: (loaded: number, total: number) => void) {
  if (!sessions.has(url)) {
    sessions.set(url, (async () => {
      const o = await ort();
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`Couldn't download the model (${res.status}).`);
      const total = Number(res.headers.get("content-length")) || 0;
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); loaded += value.length; onProgress?.(loaded, total);
      }
      const buf = new Uint8Array(loaded);
      let off = 0;
      for (const c of chunks) { buf.set(c, off); off += c.length; }
      return o.InferenceSession.create(buf, { executionProviders: ["wasm"] });
    })().catch((e) => { sessions.delete(url); throw e; }));
  }
  return sessions.get(url)!;
}

let vocabP: Promise<Record<string, number>> | null = null;
export const esmVocab = () => (vocabP ??= fetch("/models/esm2_vocab.json").then((r) => r.json()));

export function cleanProtein(seq: string, max = 1022) {
  const s = seq.replace(/^>.*$/gm, "").replace(/[\s\d*]/g, "").toUpperCase();
  if (s.length < 10) throw new Error("Paste a protein sequence of at least 10 amino acids.");
  if (/[^ACDEFGHIKLMNPQRSTVWYXBZUO]/.test(s)) throw new Error("Only amino-acid letters are allowed.");
  if (/^[ACGTUN]+$/.test(s)) throw new Error("That looks like DNA. These models need a protein sequence.");
  if (s.length > max) throw new Error(`Up to ${max} amino acids at once. Paste a domain or fragment.`);
  return s;
}

async function ids(seq: string, o: typeof OrtNS) {
  const v = await esmVocab();
  const arr = [v["<cls>"], ...[...seq].map((c) => v[c] ?? v["<unk>"]), v["<eos>"]];
  return { arr, tensor: (a: number[]) => new o.Tensor("int64", BigInt64Array.from(a.map(BigInt)), [1, a.length]) };
}

function logSoftmax(row: Float32Array): Float32Array {
  let m = -Infinity; for (const x of row) m = Math.max(m, x);
  let s = 0; for (const x of row) s += Math.exp(x - m);
  const l = Math.log(s) + m;
  return row.map((x) => x - l);
}

/** Wild-type-marginal scan (one forward pass) + masked-marginal scores for listed variants, with ESM-2 150M. */
export async function esmScan(seq: string, variants: string[], onProgress?: (msg: string) => void) {
  const o = await ort();
  const sess = await session(ESM150_URL, (l, t) => onProgress?.(`Downloading ESM-2 150M (once): ${(l / 1e6).toFixed(0)}${t ? ` of ${(t / 1e6).toFixed(0)}` : ""} MB`));
  const v = await esmVocab();
  const { arr, tensor } = await ids(seq, o);
  onProgress?.("Running ESM-2 on your sequence");
  const run = async (a: number[]) => {
    const out = await sess.run({ input_ids: tensor(a), attention_mask: tensor(a.map(() => 1)) });
    return out.logits.data as Float32Array;
  };
  const logits = await run(arr);
  const V = logits.length / arr.length;
  const aaIds = [...AA].map((a) => v[a]);
  const llr: number[][] = [], wt: number[] = [], sens: number[] = [];
  for (let i = 0; i < seq.length; i++) {
    const lp = logSoftmax(logits.slice((i + 1) * V, (i + 2) * V));
    const w = lp[v[seq[i]] ?? v["<unk>"]];
    const row = aaIds.map((id) => +(lp[id] - w).toFixed(3));
    llr.push(row); wt.push(w);
    const others = row.filter((_, j) => AA[j] !== seq[i]);
    sens.push(+(others.reduce((a, b) => a + b, 0) / others.length).toFixed(3));
  }
  const scored: { variant: string; score?: number; error?: string }[] = [];
  for (const raw of variants.slice(0, 10)) {
    const m = /^([ACDEFGHIKLMNPQRSTVWY])(\d+)([ACDEFGHIKLMNPQRSTVWY])$/.exec(raw.trim().toUpperCase());
    if (!m) { scored.push({ variant: raw, error: "Use the form R175H" }); continue; }
    const pos = +m[2];
    if (pos < 1 || pos > seq.length || seq[pos - 1] !== m[1]) { scored.push({ variant: raw.toUpperCase(), error: `Position ${pos} is ${seq[pos - 1] ?? "outside the sequence"}, not ${m[1]}` }); continue; }
    onProgress?.(`Scoring ${raw.toUpperCase()}`);
    const masked = [...arr]; masked[pos] = v["<mask>"];
    const lg = await run(masked);
    const lp = logSoftmax(lg.slice(pos * V, (pos + 1) * V));
    scored.push({ variant: raw.toUpperCase(), score: +(lp[v[m[3]]] - lp[v[m[1]]]).toFixed(3) });
  }
  return { sequence: seq, length: seq.length, llr, sensitivity: sens, meanWt: +(wt.reduce((a, b) => a + b, 0) / wt.length).toFixed(4), variants: scored };
}

/** Mean-pooled ESM-2 35M embedding (same int8 model the BioNexus localisation head was trained on). */
export async function esmEmbed(seq: string, onProgress?: (msg: string) => void) {
  const o = await ort();
  const sess = await session(ESM35_EMBED_URL, (l, t) => onProgress?.(`Downloading ESM-2 35M (once): ${(l / 1e6).toFixed(0)}${t ? ` of ${(t / 1e6).toFixed(0)}` : ""} MB`));
  const { arr, tensor } = await ids(seq, o);
  const out = await sess.run({ input_ids: tensor(arr) });
  const h = out.hidden.data as Float32Array;
  const D = h.length / arr.length;
  const e = new Float32Array(D);
  for (let i = 1; i < arr.length - 1; i++) for (let d = 0; d < D; d++) e[d] += h[i * D + d];
  for (let d = 0; d < D; d++) e[d] /= arr.length - 2;
  return e;
}

export type LinearHead = { classes: string[]; mean: number[]; scale: number[]; coef: number[][]; intercept: number[] };
export function predictLinear(h: LinearHead, x: Float32Array | number[]) {
  const z = Array.from(x, (v, i) => (v - h.mean[i]) / h.scale[i]);
  const logits = h.coef.map((w, k) => w.reduce((a, wi, i) => a + wi * z[i], h.intercept[k]));
  const m = Math.max(...logits);
  const e = logits.map((l) => Math.exp(l - m));
  const s = e.reduce((a, b) => a + b, 0);
  return h.classes.map((c, k) => ({ label: c, p: e[k] / s })).sort((a, b) => b.p - a.p);
}

/** Slide a BioNexus DNA CNN along a sequence (reverse-complement averaged). */
export async function dnaScan(seq: string, task: "promoter" | "coding", step: number) {
  const o = await ort();
  const meta = await fetch(`/models/dna_${task}.json`).then((r) => r.json());
  const sess = await session(`/models/dna_${task}.onnx`);
  const L: number = meta.length;
  const s = seq.replace(/^>.*$/gm, "").replace(/[\s\d]/g, "").toUpperCase().replace(/U/g, "T");
  if (s.length < 50) throw new Error("Paste at least 50 bases of DNA.");
  if (/[^ACGTN]/.test(s)) throw new Error("Only A, C, G, T and N are allowed.");
  if (s.length > 100_000) throw new Error("Up to 100,000 bases per scan.");
  const starts: number[] = [];
  if (s.length <= L) starts.push(0);
  else { for (let i = 0; i + L <= s.length; i += step) starts.push(i); if (starts[starts.length - 1] !== s.length - L) starts.push(s.length - L); }
  const idx: Record<string, number> = { A: 0, C: 1, G: 2, T: 3 };
  const enc = (w: string, rc: boolean) => {
    const x = new Float32Array(4 * L);
    for (let p = 0; p < Math.min(w.length, L); p++) {
      const b = w[p], k = idx[b];
      const pos = rc ? L - 1 - p : p;  // flip positions (padding sits at the start after flipping, as in training)
      if (k === undefined) for (let c = 0; c < 4; c++) x[c * L + pos] = 0.25;
      else x[(rc ? 3 - k : k) * L + pos] = 1;
    }
    return x;
  };
  const out: ({ start: number; end: number } & Record<string, number>)[] = [];
  const C = meta.classes.length;
  for (let b = 0; b < starts.length; b += 128) {
    const batch = starts.slice(b, b + 128);
    const runOne = async (rc: boolean) => {  // one session runs one inference at a time
      const data = new Float32Array(batch.length * 4 * L);
      batch.forEach((st, i) => data.set(enc(s.slice(st, st + L), rc), i * 4 * L));
      const r = await sess.run({ x: new o.Tensor("float32", data, [batch.length, 4, L]) });
      return r.logits.data as Float32Array;
    };
    const f = await runOne(false);
    const r = await runOne(true);
    batch.forEach((st, i) => {
      const sm = (a: Float32Array) => { const row = Array.from(a.slice(i * C, (i + 1) * C)); const m = Math.max(...row); const e = row.map((v) => Math.exp(v - m)); const z = e.reduce((p, q) => p + q, 0); return e.map((v) => v / z); };
      const pf = sm(f), pr = sm(r);
      const rec: { start: number; end: number } & Record<string, number> = { start: st + 1, end: Math.min(st + L, s.length) } as never;
      meta.classes.forEach((c: string, k: number) => { rec[c] = +((pf[k] + pr[k]) / 2).toFixed(4); });
      out.push(rec);
    });
  }
  return { meta, windows: out, length: s.length };
}
