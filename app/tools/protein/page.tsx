"use client";

import { useEffect, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, AiPanel, BarChart, ErrorBox, LineChart, Metric } from "../components";
import CodeExport from "../CodeExport";
import { api, mdTable } from "../lib";

const EXAMPLE = `>P01308 Insulin, Homo sapiens (example)
MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN`;

type ProteinResult = {
  seq_id: string; length: number; molecular_weight: number; isoelectric_point: number; charge_at_ph7: number;
  aromaticity: number; instability_index: number; stable: boolean; gravy: number; extinction_reduced: number;
  extinction_cystines: number; helix_fraction: number; turn_fraction: number; sheet_fraction: number;
  composition_percent: Record<string, number>; nonstandard_removed: number; software: string;
  hydropathy: { x: number[]; y: number[]; window: number } | null; records: string[];
};

export default function ProteinPage() {
  const [text, setText] = useState(EXAMPLE);
  const [window, setWindow] = useState(9);
  const [res, setRes] = useState<ProteinResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [ai, setAi] = useState<{ text: string; model: string } | null>(null);
  const [acc, setAcc] = useState("");

  async function fetchAcc() {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ fasta: string }>("protein/fetch", { json: { accession: acc.trim() } });
      setText(r.fasta);
      await run({ t: r.fasta });
    } catch (e) { setErr(e as Error); setBusy(false); }
  }

  async function run(opts: { t?: string; rid?: string; w?: number } = {}) {
    setBusy(true); setErr(null); setAi(null);
    try {
      setRes(await api<ProteinResult>("protein", { json: { text: opts.t ?? text, window: opts.w ?? window, record_id: opts.rid } }));
    } catch (e) { setErr(e as Error); setRes(null); }
    setBusy(false);
  }

  useEffect(() => {
    // Arriving from DNA analysis with an ORF protein
    const seq = new URLSearchParams(location.search).get("seq");
    if (seq) { setText(seq); run({ t: seq }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <h1 className="tools-title">🧪 Protein analysis</h1>
      <div className="panel">
        <label className="field-label" htmlFor="seq">Protein sequence or FASTA <Label kind="data">Input</Label></label>
        <textarea id="seq" className="seq-input" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={busy} onClick={() => run()}>{busy ? "Analysing…" : "Analyse"}</button>
          <button className="btn btn-outline" onClick={() => setText(EXAMPLE)}>Example</button>
          <button className="btn btn-outline" onClick={() => { setText(""); setRes(null); }}>Clear</button>
          <label className="btn btn-outline file-btn">Upload FASTA
            <input type="file" accept=".fa,.fasta,.faa,.txt" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (f) setText(await f.text());
            }} />
          </label>
        </div>
        <div className="row-wrap" style={{ marginTop: 12 }}>
          <input className="input" style={{ maxWidth: 260 }} placeholder="Protein accession, e.g. NP_000198.1 or P01308"
            value={acc} onChange={(e) => setAcc(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && acc.trim().length >= 3) fetchAcc(); }} />
          <button className="btn btn-outline" disabled={busy || acc.trim().length < 3} onClick={fetchAcc}>Fetch from NCBI</button>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>Computed with Biopython ProtParam — the same methods as ExPASy ProtParam.</p>
      </div>

      <ErrorBox error={err} />

      {res && (
        <>
          {res.records.length > 1 && (
            <div className="panel row-wrap">
              <span className="small">Record:</span>
              <select className="input" style={{ maxWidth: 320 }} value={res.seq_id} onChange={(e) => run({ rid: e.target.value })}>
                {res.records.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
          )}
          <div className="panel">
            <Label kind="computed">Computed · validated · {res.software}</Label>
            {res.nonstandard_removed > 0 && (
              <p className="warn-box">{res.nonstandard_removed} non-standard residue(s) (B, X, Z, U, O) were excluded.</p>
            )}
            <div className="metric-grid">
              <Metric label="Length" value={`${res.length} aa`} />
              <Metric label="Molecular weight" value={`${(res.molecular_weight / 1000).toFixed(2)} kDa`} />
              <Metric label="Theoretical pI" value={res.isoelectric_point} />
              <Metric label="Charge at pH 7" value={res.charge_at_ph7} />
              <Metric label="Instability index" value={<>{res.instability_index} <span className={res.stable ? "tag-ok" : "tag-warn"}>{res.stable ? "stable" : "unstable"}</span></>} />
              <Metric label="GRAVY" value={res.gravy} />
              <Metric label="Aromaticity" value={res.aromaticity} />
              <Metric label="ε280 reduced" value={res.extinction_reduced.toLocaleString()} />
              <Metric label="ε280 cystines" value={res.extinction_cystines.toLocaleString()} />
            </div>
            <p className="small">ε280 in M⁻¹ cm⁻¹. Instability index &lt; 40 predicts a stable protein. Helix / turn / sheet propensity:{" "}
              {res.helix_fraction.toFixed(2)} / {res.turn_fraction.toFixed(2)} / {res.sheet_fraction.toFixed(2)} (residue propensities, not a structure prediction).</p>
            <div className="chart-grid">
              <div>
                <p className="chart-title">Amino-acid composition (%)</p>
                <BarChart data={Object.entries(res.composition_percent).map(([k, v]) => ({ label: k, value: v }))} />
              </div>
              {res.hydropathy && (
                <div>
                  <p className="chart-title">Kyte–Doolittle hydropathy (window {res.hydropathy.window})
                    <select className="inline-select" value={window} onChange={(e) => { const w = Number(e.target.value); setWindow(w); run({ rid: res.seq_id, w }); }}>
                      {[5, 7, 9, 11, 13, 15, 17, 19, 21].map((w) => <option key={w}>{w}</option>)}
                    </select>
                  </p>
                  <LineChart x={res.hydropathy.x} y={res.hydropathy.y} yLabel="score" xLabel="residue" color="var(--ai)"
                    refLines={[{ y: 0, label: "0" }, { y: 1.6, label: "≈TM threshold (w19)" }]} />
                </div>
              )}
            </div>
          </div>

          <AiPanel
            request={(context) => api("explain", { json: { kind: "protein", text, record_id: res.seq_id, context } })}
            onResult={(r) => setAi({ text: r.text, model: `${r.provider} ${r.model}` })}
          />

          <CodeExport analysis={{ kind: "protein", sequence: (text.split(/>/).filter(Boolean).length > 1 ? ">" + text.split(/>/).filter(Boolean)[0] : text).split(/\r?\n/).filter((l) => !l.startsWith(">")).join("").replace(/[^A-Za-z*]/g, "").toUpperCase().replace(/\*$/, "") }} />

          <div className="row-wrap" style={{ margin: "16px 0 40px" }}>
            <AddToReport build={() => ({
              title: `Protein analysis — ${res.seq_id}`, kind: "Protein analysis", software: res.software,
              computed: mdTable([
                ["Protein ID", res.seq_id], ["Length", `${res.length} aa`], ["Molecular weight", `${res.molecular_weight} Da`],
                ["Theoretical pI", res.isoelectric_point], ["Net charge at pH 7", res.charge_at_ph7],
                ["Instability index", `${res.instability_index} (${res.stable ? "stable" : "unstable"})`],
                ["GRAVY", res.gravy], ["Aromaticity", res.aromaticity],
                ["Extinction coefficient 280 nm", `${res.extinction_reduced} (reduced) / ${res.extinction_cystines} (cystines) M-1 cm-1`],
                ["Helix / turn / sheet propensity", `${res.helix_fraction} / ${res.turn_fraction} / ${res.sheet_fraction}`],
              ]),
              ai_text: ai?.text || "", ai_model: ai?.model || "", sources: [],
            })} />
          </div>
        </>
      )}
    </>
  );
}
