"use client";

import { useEffect, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ChartCard, ErrorBox, LineChart, Metric } from "../components";
import { mdTable } from "../lib";
import { compute, computeReady, waitForJob } from "../compute";

type Tab = "esm" | "loc" | "dna" | "cards";
type Scan = { sequence: string; length: number; amino_acids: string[]; llr: number[][]; position_sensitivity: number[]; mean_wt_logprob: number;
  model: string; method: string; variants?: { variant: string; masked_marginal_llr?: number; error?: string }[] };
type Loc = { length: number; predictions: { compartment: string; probability: number }[]; model: string; metrics: Record<string, number | string> };
type Dna = { task: string; classes: string[]; window: number; length: number; windows: ({ start: number; end: number } & Record<string, number>)[];
  best_window: { start: number; end: number } & Record<string, number>; positive_class: string; metrics: Record<string, number>; model: string };
type Card = { id: string; title: string; type: string; data: string; metrics: Record<string, number | null>; evaluation?: string; classes?: string[];
  per_class_f1?: Record<string, number>; train?: number; test?: number; note?: string };

const P53 = ">sp|P04637|P53_HUMAN Cellular tumor antigen p53\nMEEPQSDPSVEPPLSQETFSDLWKLLPENNVLSPLPSQAMDDLMLSPDDIEQWFTEDPGPDEAPRMPEAAPPVAPAPAAPTPAAPAPAPSWPLSSSVPSQKTYQGSYGFRLGFLHSGTAKSVTCTYSPALNKMFCQLAKTCPVQLWVDSTPPPGTRVRAMAIYKQSQHMTEVVRRCPHHERCSDSDGLAPPQHLIRVEGNLRVEYLDDRNTFRHSVVVPYEPPEVGSDCTTIHYNYMCNSSCMGGMNRRPILTIITLEDSSGNLLGRNSFEVRVCACPGRDRRTEEENLRKKGEPHHELPPGSTKRALPNNTSSSPQPKKKPLDGEYFTLQIRGRERFEMFRELNEALELKDAQAGKEPGGSRAHSSHLKSKKGQSTSRHKKLMFKTEGPDSD";
const INSULIN_CDS = "ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGCGGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAGGTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAACAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG";  // human INS coding sequence (preproinsulin), as used in BioNexus tests

function Heatmap({ scan }: { scan: Scan }) {
  const L = scan.length, cw = Math.max(1.2, Math.min(6, 900 / L)), ch = 8, left = 14, top = 4;
  const W = left + L * cw + 4, H = top + 20 * ch + 14;
  const col = (v: number) => {
    const t = Math.max(-1, Math.min(1, v / 8));
    if (t >= 0) return `rgb(${255 - t * 120},${255 - t * 40},${255 - t * 120})`;
    const u = -t; return `rgb(255,${Math.round(255 - u * 175)},${Math.round(255 - u * 175)})`;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="ESM-2 substitution scores" style={{ background: "#fff" }}>
      {scan.amino_acids.map((a, j) => <text key={a} x={left - 3} y={top + j * ch + 6} fontSize={6} textAnchor="end">{a}</text>)}
      {scan.llr.map((row, i) => row.map((v, j) => (
        <rect key={`${i}-${j}`} x={left + i * cw} y={top + j * ch} width={cw} height={ch} fill={scan.sequence[i] === scan.amino_acids[j] ? "#333" : col(v)}>
          {cw >= 3 && <title>{`${scan.sequence[i]}${i + 1}${scan.amino_acids[j]}: ${v}`}</title>}
        </rect>
      )))}
      {Array.from({ length: Math.floor(L / 50) + 1 }, (_, k) => k * 50).filter((x) => x > 0).map((x) => (
        <text key={x} x={left + (x - 0.5) * cw} y={H - 2} fontSize={6} textAnchor="middle">{x}</text>
      ))}
    </svg>
  );
}

function EsmTab() {
  const [seq, setSeq] = useState("");
  const [vars, setVars] = useState("");
  const [res, setRes] = useState<Scan | null>(null);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState<Error | null>(null);
  const run = async (s = seq, v = vars) => {
    setErr(null); setRes(null); setStatus("Submitting…");
    try {
      const { job } = await compute<{ job: string }>("esm/scan", { json: { sequence: s, variants: v.split(/[\s,;]+/).filter(Boolean).slice(0, 10) } });
      setRes(await waitForJob<Scan>(job, (j) => setStatus(`${j.progress}… (${Math.round(j.elapsed)} s)`)));
    } catch (e) { setErr(e as Error); }
    setStatus("");
  };
  const worst = res ? res.position_sensitivity.map((v, i) => ({ i, v })).sort((a, b) => a.v - b.v).slice(0, 12) : [];
  return (
    <>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>
          <b>ESM-2</b> (Meta AI, 650 million parameters) learned the &ldquo;grammar&rdquo; of proteins from 65 million sequences. Without any training on mutations, it scores how natural
          each possible amino-acid substitution looks — a zero-shot estimate of mutational tolerance (Meier et al. 2021).
        </p>
        <textarea className="input" rows={5} style={{ width: "100%", fontFamily: "monospace" }} value={seq} onChange={(e) => setSeq(e.target.value)} placeholder=">my_protein\nMEEPQSDPSV…" />
        <input className="input" style={{ width: "100%", marginTop: 6 }} value={vars} onChange={(e) => setVars(e.target.value)} placeholder="Variants to score (optional, up to 10): R175H, R273H, P72R" />
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={!!status || !seq.trim() || !computeReady()} onClick={() => run()}>{status ? "Running…" : "Run ESM-2"}</button>
          <button className="btn btn-outline" disabled={!!status || !computeReady()} onClick={() => { setSeq(P53); setVars("R175H R248Q R273H P72R"); run(P53, "R175H R248Q R273H P72R"); }}>Example: p53 with cancer hotspots</button>
        </div>
        {status && <p className="small">{status}</p>}
      </div>
      <ErrorBox error={err} />
      {res && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="ai">AI model prediction · {res.model}</Label>
            <div className="metric-grid">
              <Metric label="Length" value={`${res.length} aa`} />
              <Metric label="Mean log P(wild type)" value={res.mean_wt_logprob} hint="Closer to 0 = the model finds the sequence more natural" />
            </div>
            {res.variants && res.variants.length > 0 && (
              <table className="data-table"><thead><tr><th>Variant</th><th>ESM-2 score (masked marginal)</th><th>Reading</th></tr></thead>
                <tbody>{res.variants.map((v) => (
                  <tr key={v.variant}><td>{v.variant}</td><td>{v.error || v.masked_marginal_llr}</td>
                    <td className="small">{v.masked_marginal_llr === undefined ? "" : v.masked_marginal_llr < -4 ? "strongly disfavoured (likely damaging)" : v.masked_marginal_llr < -1.5 ? "disfavoured" : "tolerated"}</td></tr>
                ))}</tbody></table>
            )}
            <p className="small">{res.method} Scores are log-likelihood ratios: negative = the model considers the change unlikely. Research use only — not a clinical classification.</p>
          </div>
          <ChartCard kind="ai" title="Substitution landscape" file="esm2_landscape" note="Rows: substituting amino acid; columns: position. Red = disfavoured, green = favoured, black = wild type."
            csv={["position,wt," + res.amino_acids.join(","), ...res.llr.map((r, i) => `${i + 1},${res.sequence[i]},${r.join(",")}`)].join("\n")}>
            <div style={{ overflowX: "auto" }}><Heatmap scan={res} /></div>
          </ChartCard>
          <ChartCard kind="ai" title="Position sensitivity" file="esm2_sensitivity" note="Mean score of the 19 substitutions at each position. Dips = positions where most changes are disfavoured (often buried or functional)."
            csv={["position,mean_llr", ...res.position_sensitivity.map((v, i) => `${i + 1},${v}`)].join("\n")}>
            <LineChart x={res.position_sensitivity.map((_, i) => i + 1)} y={res.position_sensitivity} xLabel="Position" yLabel="Mean LLR" />
            <p className="small">Most sensitive positions: {worst.map((w) => `${res.sequence[w.i]}${w.i + 1}`).join(", ")}</p>
          </ChartCard>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `ESM-2 mutational scan (${res.length} aa)`, kind: "Protein language model",
              computed: "", ai_model: res.model,
              ai_text: `Zero-shot ESM-2 scores. Most sensitive positions: ${worst.map((w) => `${res.sequence[w.i]}${w.i + 1}`).join(", ")}.` +
                (res.variants?.length ? "\n\n" + mdTable(res.variants.map((v) => [v.variant, v.error || String(v.masked_marginal_llr)] as [string, string])) : ""),
              software: "ESM-2 via Hugging Face transformers on the BioNexus compute server", sources: ["https://doi.org/10.1126/science.ade2574"],
            })} />
          </div>
        </>
      )}
    </>
  );
}

function LocTab() {
  const [seq, setSeq] = useState("");
  const [res, setRes] = useState<Loc | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const run = async (s = seq) => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await compute<Loc>("predict/localisation", { json: { sequence: s } })); } catch (e) { setErr(e as Error); }
    setBusy(false);
  };
  return (
    <>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>BioNexus&apos;s own model predicts where a protein lives in a human cell (7 compartments), from ESM-2 embeddings.</p>
        <textarea className="input" rows={5} style={{ width: "100%", fontFamily: "monospace" }} value={seq} onChange={(e) => setSeq(e.target.value)} placeholder="Protein sequence" />
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={busy || !seq.trim() || !computeReady()} onClick={() => run()}>{busy ? "Predicting…" : "Predict localisation"}</button>
          <button className="btn btn-outline" disabled={busy || !computeReady()} onClick={() => { setSeq(P53); run(P53); }}>Example: p53</button>
        </div>
      </div>
      <ErrorBox error={err} />
      {res && (
        <div className="panel" style={{ marginTop: 14 }}>
          <Label kind="ai">AI model prediction · {res.model}</Label>
          {res.predictions.map((p) => (
            <div key={p.compartment} style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0" }}>
              <span className="small" style={{ width: 170 }}>{p.compartment}</span>
              <div style={{ flex: 1, background: "var(--line)", borderRadius: 4, height: 12 }}><div style={{ width: `${p.probability * 100}%`, background: "var(--teal)", height: 12, borderRadius: 4 }} /></div>
              <span className="small" style={{ width: 50, textAlign: "right" }}>{(p.probability * 100).toFixed(1)}%</span>
            </div>
          ))}
          <p className="small">Validated on whole protein families held out from training: accuracy {res.metrics.accuracy}, balanced accuracy {res.metrics.balanced_accuracy}.
            Proteins in several compartments, or in compartments the model doesn&apos;t know (e.g. lysosome), may be predicted wrongly.</p>
        </div>
      )}
    </>
  );
}

function DnaTab() {
  const [seq, setSeq] = useState("");
  const [task, setTask] = useState("promoter");
  const [res, setRes] = useState<Dna | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const run = async (s = seq, t = task) => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await compute<Dna>("predict/dna", { json: { sequence: s, task: t, step: 10 } })); } catch (e) { setErr(e as Error); }
    setBusy(false);
  };
  return (
    <>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>BioNexus&apos;s own DNA classifiers (convolutional neural networks) scan your sequence window by window.</p>
        <div className="row-wrap">
          <button className={`btn btn-sm ${task === "promoter" ? "btn-primary" : "btn-outline"}`} onClick={() => setTask("promoter")}>Promoter detector (human)</button>
          <button className={`btn btn-sm ${task === "coding" ? "btn-primary" : "btn-outline"}`} onClick={() => setTask("coding")}>Coding vs intergenic</button>
        </div>
        <textarea className="input" rows={5} style={{ width: "100%", fontFamily: "monospace", marginTop: 8 }} value={seq} onChange={(e) => setSeq(e.target.value)} placeholder="DNA sequence (≥ 50 bp, up to 100 kb)" />
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={busy || !seq.trim() || !computeReady()} onClick={() => run()}>{busy ? "Scanning…" : "Classify"}</button>
          <button className="btn btn-outline" disabled={busy || !computeReady()} onClick={() => { setSeq(INSULIN_CDS); setTask("coding"); run(INSULIN_CDS, "coding"); }}>Example: human insulin coding sequence</button>
        </div>
      </div>
      <ErrorBox error={err} />
      {res && (
        <div className="panel" style={{ marginTop: 14 }}>
          <Label kind="ai">AI model prediction · {res.model}</Label>
          <div className="metric-grid">
            <Metric label="Sequence" value={`${res.length.toLocaleString()} bp`} />
            <Metric label="Window" value={`${res.window} bp`} />
            <Metric label={`Best ${res.positive_class} window`} value={`${res.best_window.start}–${res.best_window.end}`} />
            <Metric label="Probability" value={`${(res.best_window[res.positive_class] * 100).toFixed(1)}%`} />
          </div>
          {res.windows.length > 1 ? (
            <ChartCard kind="ai" title={`P(${res.positive_class}) along the sequence`} file={`dna_${res.task}_scan`} csv={["start,end," + res.classes.join(","), ...res.windows.map((w) => [w.start, w.end, ...res.classes.map((c) => w[c])].join(","))].join("\n")}>
              <LineChart x={res.windows.map((w) => w.start)} y={res.windows.map((w) => w[res.positive_class])} refLines={[{ y: 0.5, label: "0.5" }]} xLabel="Window start (bp)" yLabel="Probability" />
            </ChartCard>
          ) : <p>{res.classes.map((c) => `${c}: ${(res.windows[0][c] * 100).toFixed(1)}%`).join(" · ")}</p>}
          <p className="small">Test-set performance: accuracy {res.metrics.test_accuracy}{res.metrics.test_auroc ? `, AUROC ${res.metrics.test_auroc}` : ""}. Short sequences are padded; use ≥ {res.window} bp.</p>
        </div>
      )}
    </>
  );
}

function Cards() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  useEffect(() => { compute<Card[]>("models").then(setCards).catch((e) => setErr(e)); }, []);
  return (
    <>
      <ErrorBox error={err} />
      {cards?.map((c) => (
        <div key={c.id} className="panel" style={{ marginTop: 12 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: "1.05rem" }}>{c.title}</h3>
          <p className="small" style={{ margin: 0 }}>{c.type} · {c.data}{c.evaluation ? ` · evaluated with ${c.evaluation}` : ""}</p>
          <div className="metric-grid">{Object.entries(c.metrics).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => <Metric key={k} label={k.replace(/_/g, " ")} value={String(v)} />)}</div>
          {c.classes && <p className="small">Classes: {c.classes.join(", ")}</p>}
          {c.per_class_f1 && <p className="small">Per-class F1: {Object.entries(c.per_class_f1).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}
          {c.note && <p className="small">{c.note}</p>}
        </div>
      ))}
    </>
  );
}

export default function AiModelsPage() {
  const [tab, setTab] = useState<Tab>("esm");
  return (
    <>
      <h1 className="tools-title">🤖 AI models for biology</h1>
      {!computeReady() && <div className="panel" style={{ borderColor: "#E67E22" }}><p className="small" style={{ margin: 0 }}>The compute server for these models is being set up. It will switch on automatically.</p></div>}
      <div className="row-wrap" role="tablist" style={{ marginBottom: 12 }}>
        {([["esm", "ESM-2 protein language model"], ["loc", "Protein localisation (BioNexus)"], ["dna", "DNA classifiers (BioNexus)"], ["cards", "Model cards & accuracy"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`btn btn-sm ${tab === k ? "btn-primary" : "btn-outline"}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "esm" && <EsmTab />}
      {tab === "loc" && <LocTab />}
      {tab === "dna" && <DnaTab />}
      {tab === "cards" && <Cards />}
      <p className="small" style={{ marginTop: 16 }}>
        These are machine-learning predictions, clearly labelled as such and kept separate from computed results. Every BioNexus model lists the data it was trained on and its accuracy on held-out test data.
      </p>
    </>
  );
}
