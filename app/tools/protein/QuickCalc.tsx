"use client";

import Link from "next/link";
import { useState } from "react";
import Label from "../../components/Label";
import { ErrorBox, Metric } from "../components";
import { api } from "../lib";
import type { MetricKey } from "./calculators";

const EXAMPLE = `>P01308 Insulin, Homo sapiens (example)
MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN`;

/** The subset of the /api/py/protein response these pages display. */
type Result = {
  seq_id: string;
  length: number;
  molecular_weight: number;
  isoelectric_point: number;
  charge_at_ph7: number;
  extinction_reduced: number;
  extinction_cystines: number;
  software: string;
};

/**
 * One-property calculator. Deliberately small: these pages exist to answer a
 * single question fast, so the full property table, hydropathy plot, charts and
 * AI explanation stay on /tools/protein and are linked rather than duplicated.
 *
 * The value comes from the same Biopython ProtParam endpoint the main tool uses.
 */
export default function QuickCalc({ metric }: { metric: MetricKey }) {
  const [text, setText] = useState(EXAMPLE);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  async function run() {
    setBusy(true);
    setErr(null);
    try {
      setRes(await api<Result>("protein", { json: { text, window: 9 } }));
    } catch (e) {
      setErr(e as Error);
      setRes(null);
    }
    setBusy(false);
  }

  return (
    <>
      <div className="panel">
        <label className="field-label" htmlFor="seq">
          Protein sequence or FASTA <Label kind="data">Input</Label>
        </label>
        <textarea
          id="seq"
          className="seq-input"
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={busy} onClick={run}>
            {busy ? "Calculating…" : "Calculate"}
          </button>
          <button className="btn" disabled={busy} onClick={() => { setText(EXAMPLE); setRes(null); setErr(null); }}>
            Reset to example
          </button>
        </div>
      </div>

      {err && <ErrorBox error={err} />}

      {res && (
        <div className="panel">
          <p className="small">
            {res.seq_id} · {res.length} residues
          </p>
          <div className="metric-grid">{metricTiles(metric, res)}</div>
          <p className="small">
            <b>Computed by:</b> {res.software}. Not AI-generated.{" "}
            <Link href="/tools/protein">Open the full protein analysis</Link> for amino acid composition,
            instability index, GRAVY hydropathy and a plain-language explanation of this sequence.
          </p>
        </div>
      )}
    </>
  );
}

function metricTiles(metric: MetricKey, r: Result) {
  if (metric === "molecular_weight") {
    return (
      <>
        <Metric label="Molecular weight" value={`${r.molecular_weight.toLocaleString(undefined, { maximumFractionDigits: 2 })} Da`} />
        <Metric label="In kilodaltons" value={`${(r.molecular_weight / 1000).toFixed(2)} kDa`} />
        <Metric label="Length" value={`${r.length} aa`} />
      </>
    );
  }
  if (metric === "isoelectric_point") {
    return (
      <>
        <Metric label="Isoelectric point (pI)" value={r.isoelectric_point.toFixed(2)} />
        <Metric label="Net charge at pH 7" value={r.charge_at_ph7.toFixed(2)} />
        <Metric label="Length" value={`${r.length} aa`} />
      </>
    );
  }
  // Extinction coefficient. The 1 mg/mL absorbance is the molar coefficient
  // divided by the molecular weight — both of those come from ProtParam.
  const a280red = r.molecular_weight > 0 ? r.extinction_reduced / r.molecular_weight : 0;
  const a280cys = r.molecular_weight > 0 ? r.extinction_cystines / r.molecular_weight : 0;
  return (
    <>
      <Metric label="ε at 280 nm, cysteines reduced" value={`${r.extinction_reduced.toLocaleString()} M⁻¹cm⁻¹`} />
      <Metric label="ε at 280 nm, as cystines" value={`${r.extinction_cystines.toLocaleString()} M⁻¹cm⁻¹`} />
      <Metric label="A280 at 1 mg/mL, reduced" value={a280red.toFixed(3)} />
      <Metric label="A280 at 1 mg/mL, cystines" value={a280cys.toFixed(3)} />
    </>
  );
}
