"use client";

import { useState } from "react";
import Label from "../../components/Label";
import { AddToReport, AiPanel, BarChart, ErrorBox, LineChart, Metric } from "../components";
import CodeExport from "../CodeExport";
import { api, mdTable } from "../lib";

const EXAMPLE = `>human_INS_CDS preproinsulin coding sequence (example)
ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGCGGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAGGTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAACAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG`;

const CODES: Record<number, string> = {
  1: "1 · Standard", 2: "2 · Vertebrate mitochondrial", 3: "3 · Yeast mitochondrial",
  4: "4 · Mycoplasma", 5: "5 · Invertebrate mitochondrial", 11: "11 · Bacterial / plastid",
};
const BASE_COLORS = { A: "#2e9e6b", T: "#d1603d", G: "#0f8b8d", C: "#6b4fc7" };

type ORF = { strand: string; frame: number; start: number; end: number; length_aa: number; protein: string };
type DnaResult = {
  seq_id: string; length: number; counts: Record<string, number>; ambiguous_bases: number; gc_percent: number;
  mw_ssdna: number | null; mw_dsdna: number | null; tm_celsius: number | null; tm_method: string;
  reverse_complement: string; translations: Record<string, string>; orfs: ORF[]; orf_count: number;
  genetic_code: number; software: string; gc_window: { x: number[]; y: number[]; window: number }; records: string[];
};

export default function DnaPage() {
  const [text, setText] = useState(EXAMPLE);
  const [acc, setAcc] = useState("");
  const [minOrf, setMinOrf] = useState(30);
  const [table, setTable] = useState(1);
  const [window, setWindow] = useState(100);
  const [recordId, setRecordId] = useState<string | undefined>();
  const [res, setRes] = useState<DnaResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [tab, setTab] = useState<"orfs" | "frames" | "rc">("orfs");
  const [ai, setAi] = useState<{ text: string; model: string } | null>(null);

  async function run(opts: { t?: string; rid?: string } = {}) {
    setBusy(true); setErr(null); setAi(null);
    try {
      const r = await api<DnaResult>("dna", { json: { text: opts.t ?? text, min_orf: minOrf, table, window, record_id: opts.rid ?? recordId } });
      setRes(r); setRecordId(r.seq_id);
    } catch (e) { setErr(e as Error); setRes(null); }
    setBusy(false);
  }

  async function fetchAcc() {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ fasta: string }>("dna/fetch", { json: { accession: acc.trim() } });
      setText(r.fasta); setRecordId(undefined);
      await run({ t: r.fasta, rid: "" });
    } catch (e) { setErr(e as Error); setBusy(false); }
  }

  return (
    <>
      <h1 className="tools-title">🧬 DNA analysis</h1>
      <div className="panel">
        <label className="field-label" htmlFor="seq">Sequence or FASTA <Label kind="data">Input</Label></label>
        <textarea id="seq" className="seq-input" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={busy} onClick={() => { setRecordId(undefined); run({ rid: "" }); }}>
            {busy ? "Analysing…" : "Analyse"}
          </button>
          <button className="btn btn-outline" onClick={() => setText(EXAMPLE)}>Example</button>
          <button className="btn btn-outline" onClick={() => { setText(""); setRes(null); }}>Clear</button>
          <label className="btn btn-outline file-btn">
            Upload FASTA
            <input type="file" accept=".fa,.fasta,.fna,.txt,.seq" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              if (f.size > 600_000) { setErr(new Error("Please upload a file under 600 KB.")); return; }
              setText(await f.text());
            }} />
          </label>
        </div>
        <div className="row-wrap" style={{ marginTop: 12 }}>
          <input className="input" style={{ maxWidth: 260 }} placeholder="NCBI accession, e.g. NM_000207.3"
            value={acc} onChange={(e) => setAcc(e.target.value)} />
          <button className="btn btn-outline" disabled={busy || acc.trim().length < 3} onClick={fetchAcc}>Fetch from NCBI</button>
        </div>
        <details style={{ marginTop: 12 }}>
          <summary className="small">Settings</summary>
          <div className="settings-grid">
            <label>Min ORF length (aa)<input className="input" type="number" min={10} max={1000} value={minOrf}
              onChange={(e) => setMinOrf(Number(e.target.value) || 30)} /></label>
            <label>Genetic code<select className="input" value={table} onChange={(e) => setTable(Number(e.target.value))}>
              {Object.entries(CODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>GC window (nt)<input className="input" type="number" min={10} max={5000} value={window}
              onChange={(e) => setWindow(Number(e.target.value) || 100)} /></label>
          </div>
        </details>
        <p className="small" style={{ marginBottom: 0 }}>Raw sequence or FASTA, IUPAC codes, RNA accepted (U → T). Up to 500,000 nt.</p>
      </div>

      <ErrorBox error={err} />

      {res && (
        <>
          {res.records.length > 1 && (
            <div className="panel row-wrap">
              <span className="small">Record:</span>
              <select className="input" style={{ maxWidth: 320 }} value={res.seq_id}
                onChange={(e) => { setRecordId(e.target.value); run({ rid: e.target.value }); }}>
                {res.records.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
          )}

          <div className="panel">
            <Label kind="computed">Computed · validated · {res.software}</Label>
            <div className="metric-grid">
              <Metric label="Length" value={`${res.length.toLocaleString()} nt`} />
              <Metric label="GC content" value={`${res.gc_percent}%`} />
              <Metric label="Tm" value={res.tm_celsius ? `${res.tm_celsius} °C` : "—"} />
              <Metric label="MW (ssDNA)" value={res.mw_ssdna ? `${Math.round(res.mw_ssdna).toLocaleString()} Da` : "—"} />
              <Metric label="ORFs found" value={res.orf_count} />
              <Metric label="Ambiguous" value={res.ambiguous_bases} />
            </div>
            <p className="small">Tm: {res.tm_method}</p>
            <div className="chart-grid">
              <div>
                <p className="chart-title">Base composition</p>
                <BarChart data={["A", "T", "G", "C"].map((b) => ({ label: `${b} ${(100 * res.counts[b] / res.length).toFixed(1)}%`, value: res.counts[b] }))}
                  colors={Object.fromEntries(["A", "T", "G", "C"].map((b) => [`${b} ${(100 * res.counts[b] / res.length).toFixed(1)}%`, BASE_COLORS[b as keyof typeof BASE_COLORS]]))} />
              </div>
              <div>
                <p className="chart-title">GC %, {res.gc_window.window}-nt sliding window</p>
                <LineChart x={res.gc_window.x} y={res.gc_window.y} yLabel="GC %" xLabel="nt"
                  refLines={[{ y: res.gc_percent, label: `mean ${res.gc_percent}%` }]} />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="tabs" role="tablist">
              {([["orfs", `ORFs (${res.orf_count})`], ["frames", "6-frame translation"], ["rc", "Reverse complement"]] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>
            {tab === "orfs" && (res.orfs.length ? (
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>Strand</th><th>Frame</th><th>Start</th><th>End</th><th>Length (aa)</th><th>Protein</th></tr></thead>
                <tbody>{res.orfs.slice(0, 50).map((o, i) => (
                  <tr key={i}><td>{o.strand}</td><td>{o.frame}</td><td>{o.start}</td><td>{o.end}</td><td>{o.length_aa}</td>
                    <td className="mono-cell">{o.protein.slice(0, 40)}{o.protein.length > 40 ? "…" : ""}</td></tr>))}</tbody>
              </table></div>
            ) : <p className="small">No ATG-initiated ORFs of at least {minOrf} aa.</p>)}
            {tab === "orfs" && res.orfs[0] && (
              <a className="btn btn-outline btn-sm" style={{ marginTop: 10 }}
                href={`/tools/protein?seq=${encodeURIComponent(`>${res.seq_id}_ORF1\n${res.orfs[0].protein}`)}`}>
                Analyse longest ORF protein →
              </a>
            )}
            {tab === "frames" && Object.entries(res.translations).map(([k, v]) => (
              <div key={k}><p className="small" style={{ margin: "8px 0 4px" }}>Frame {k}</p><div className="mono-box">{v}</div></div>
            ))}
            {tab === "rc" && <div className="mono-box">{res.reverse_complement}</div>}
          </div>

          <AiPanel
            request={(context) => api("explain", { json: { kind: "dna", text, record_id: res.seq_id, min_orf: minOrf, table, context } })}
            onResult={(r) => setAi({ text: r.text, model: `${r.provider} ${r.model}` })}
          />

          <CodeExport analysis={{ kind: "dna", sequence: (text.split(/>/).filter(Boolean).length > 1 ? ">" + text.split(/>/).filter(Boolean)[0] : text).split(/\r?\n/).filter((l) => !l.startsWith(">")).join("").replace(/[^A-Za-z*]/g, "").toUpperCase().replace(/\*$/, "") }} />

          <div className="row-wrap" style={{ margin: "16px 0 40px" }}>
            <AddToReport build={() => ({
              title: `DNA analysis — ${res.seq_id}`, kind: "DNA analysis", software: res.software,
              computed: mdTable([
                ["Sequence ID", res.seq_id], ["Length", `${res.length} nt`], ["GC content", `${res.gc_percent}%`],
                ["A / C / G / T", `${res.counts.A} / ${res.counts.C} / ${res.counts.G} / ${res.counts.T}`],
                ["Ambiguous bases", res.ambiguous_bases], ["Tm", res.tm_celsius ?? "not calculated"],
                ["MW ssDNA / dsDNA", `${res.mw_ssdna ?? "-"} / ${res.mw_dsdna ?? "-"} Da`],
                [`ORFs ≥ ${minOrf} aa`, res.orf_count],
                ...(res.orfs[0] ? [["Longest ORF", `strand ${res.orfs[0].strand} frame ${res.orfs[0].frame}, ${res.orfs[0].start}-${res.orfs[0].end}, ${res.orfs[0].length_aa} aa`] as [string, string]] : []),
                ["Genetic code", `NCBI table ${res.genetic_code}`],
              ]),
              ai_text: ai?.text || "", ai_model: ai?.model || "", sources: [],
            })} />
          </div>
        </>
      )}
    </>
  );
}
