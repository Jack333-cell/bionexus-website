"use client";

import { useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, BarChart, ErrorBox, LineChart, Metric } from "../components";
import { api, mdTable } from "../lib";

const DNA_EXAMPLE = `>NM_000207.3 Homo sapiens insulin (INS) mRNA, coding region (example)
ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGC
GGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAG
GTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAA
CAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG`;
const PROTEIN_EXAMPLE = `>P01308 Insulin, Homo sapiens (example)
MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN`;

type Series = { x: number[]; y: number[] };
type Bar = { label: string; value: number; count: number };
type VizResult = {
  kind: "dna" | "protein"; seq_id: string; length: number; window: number; software: string; records: string[];
  gc_percent?: number; gc_window?: Series; gc_skew?: Series; gc_skew_cumulative?: Series;
  composition: Bar[]; dinucleotides?: Bar[];
  isoelectric_point?: number; hydropathy?: (Series & { window: number }) | null; charge_curve?: Series;
};

const BASE_COLORS: Record<string, string> = { A: "#2E8B57", C: "#1F6FB2", G: "#C8811A", T: "#C0392B", "N/other": "#8a9a98" };

// ---------- downloads ----------
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Copies computed colours/fonts into the SVG so it looks the same outside the page. */
function standaloneSvg(svg: SVGSVGElement, title: string): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = svg.querySelectorAll("*");
  clone.querySelectorAll("*").forEach((el, i) => {
    const cs = getComputedStyle(src[i]);
    const style = ["fill", "stroke", "stroke-width", "stroke-dasharray", "font-size", "font-family", "opacity"]
      .map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
    el.setAttribute("style", style);
  });
  const vb = svg.viewBox.baseVal;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(vb.width * 4));
  clone.setAttribute("height", String(vb.height * 4));
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", String(vb.x)); bg.setAttribute("y", String(vb.y));
  bg.setAttribute("width", String(vb.width)); bg.setAttribute("height", String(vb.height)); bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, clone.firstChild);
  const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
  t.textContent = title; clone.insertBefore(t, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

function ChartCard({ title, note, file, csv, children }: {
  title: string; note?: string; file: string; csv: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const svg = () => ref.current?.querySelector("svg") as SVGSVGElement | null;
  return (
    <div className="panel" style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={{ margin: 0, fontSize: "1.05rem" }}>{title}</h3>
        <Label kind="computed">Computed</Label>
      </div>
      <div ref={ref} style={{ marginTop: 10 }}>{children}</div>
      {note && <p className="small" style={{ margin: "8px 0 0" }}>{note}</p>}
      <div className="row-wrap" style={{ marginTop: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={() => {
          const s = svg(); if (s) save(new Blob([standaloneSvg(s, title)], { type: "image/svg+xml" }), `${file}.svg`);
        }}>Download SVG</button>
        <button className="btn btn-outline btn-sm" onClick={() => {
          const s = svg(); if (!s) return;
          const img = new Image();
          const url = URL.createObjectURL(new Blob([standaloneSvg(s, title)], { type: "image/svg+xml" }));
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.width; c.height = img.height;
            c.getContext("2d")!.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            c.toBlob((b) => b && save(b, `${file}.png`), "image/png");
          };
          img.src = url;
        }}>Download PNG</button>
        <button className="btn btn-outline btn-sm" onClick={() => save(new Blob([csv], { type: "text/csv" }), `${file}.csv`)}>
          Download data (CSV)
        </button>
      </div>
    </div>
  );
}

const seriesCsv = (s: Series, xh: string, yh: string) => [`${xh},${yh}`, ...s.x.map((x, i) => `${x},${s.y[i]}`)].join("\n");
const barsCsv = (b: Bar[], h: string) => [`${h},count,percent`, ...b.map((d) => `${d.label},${d.count},${d.value}`)].join("\n");

export default function VisualisePage() {
  const [kind, setKind] = useState<"dna" | "protein">("dna");
  const [text, setText] = useState(DNA_EXAMPLE);
  const [win, setWin] = useState<number | "">("");
  const [res, setRes] = useState<VizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  async function run(rid?: string) {
    setBusy(true); setErr(null);
    try {
      setRes(await api<VizResult>("visualise", { json: { text, kind, window: win === "" ? null : win, record_id: rid } }));
    } catch (e) { setErr(e as Error); setRes(null); }
    setBusy(false);
  }

  function switchKind(k: "dna" | "protein") {
    setKind(k); setRes(null); setErr(null); setWin("");
    setText(k === "dna" ? DNA_EXAMPLE : PROTEIN_EXAMPLE);
  }

  const name = res ? res.seq_id.replace(/[^A-Za-z0-9_.-]/g, "_") : "";

  return (
    <>
      <h1 className="tools-title">📊 Bioinformatics visualisation</h1>
      <div className="panel">
        <div className="row-wrap" role="tablist" aria-label="Sequence type" style={{ marginBottom: 10 }}>
          <button role="tab" aria-selected={kind === "dna"} className={`btn btn-sm ${kind === "dna" ? "btn-primary" : "btn-outline"}`} onClick={() => switchKind("dna")}>DNA / RNA</button>
          <button role="tab" aria-selected={kind === "protein"} className={`btn btn-sm ${kind === "protein" ? "btn-primary" : "btn-outline"}`} onClick={() => switchKind("protein")}>Protein</button>
        </div>
        <label className="field-label" htmlFor="seq">{kind === "dna" ? "DNA/RNA" : "Protein"} sequence or FASTA <Label kind="data">Input</Label></label>
        <textarea id="seq" className="seq-input" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        <div className="row-wrap">
          <button className="btn btn-primary" disabled={busy} onClick={() => run()}>{busy ? "Drawing…" : "Visualise"}</button>
          <button className="btn btn-outline" onClick={() => setText(kind === "dna" ? DNA_EXAMPLE : PROTEIN_EXAMPLE)}>Example</button>
          <button className="btn btn-outline" onClick={() => { setText(""); setRes(null); }}>Clear</button>
          <label className="btn btn-outline file-btn">Upload FASTA
            <input type="file" accept=".fa,.fasta,.fna,.faa,.txt" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (f) setText(await f.text());
            }} />
          </label>
        </div>
        <label className="small" style={{ display: "block", marginTop: 10 }}>
          Window size ({kind === "dna" ? "nucleotides, default 100" : "residues, odd number, default 9"}):{" "}
          <input type="number" min={3} max={5000} value={win} placeholder={kind === "dna" ? "100" : "9"}
            onChange={(e) => setWin(e.target.value === "" ? "" : Number(e.target.value))} style={{ width: 90 }} />
        </label>
        <p className="small" style={{ marginBottom: 0 }}>
          Every chart is drawn from values computed by Biopython — never from AI-generated numbers.
        </p>
      </div>

      <ErrorBox error={err} />

      {res && (
        <>
          {res.records.length > 1 && (
            <div className="panel" style={{ marginTop: 14 }}>
              <label className="small">Record:{" "}
                <select value={res.seq_id} onChange={(e) => run(e.target.value)}>
                  {res.records.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
            </div>
          )}
          <div className="metric-grid">
            <Metric label="Sequence" value={res.seq_id} />
            <Metric label="Length" value={`${res.length.toLocaleString()} ${res.kind === "dna" ? "nt" : "aa"}`} />
            {res.kind === "dna"
              ? <Metric label="GC content" value={`${res.gc_percent}%`} />
              : <Metric label="Isoelectric point" value={res.isoelectric_point} />}
            <Metric label="Window" value={res.window} />
          </div>

          {res.kind === "dna" && res.gc_window && res.gc_skew && res.gc_skew_cumulative && res.dinucleotides && (
            <>
              <ChartCard title="GC content along the sequence" file={`${name}_gc_content`}
                csv={seriesCsv(res.gc_window, "position_nt", "gc_percent")}
                note={`Sliding window of ${res.window} nt. The dashed line is the whole-sequence GC content.`}>
                <LineChart x={res.gc_window.x} y={res.gc_window.y} yLabel="GC %" xLabel="nt"
                  refLines={[{ y: res.gc_percent!, label: `mean ${res.gc_percent}%` }]} />
              </ChartCard>
              <ChartCard title="GC skew (G − C) / (G + C)" file={`${name}_gc_skew`}
                csv={seriesCsv(res.gc_skew, "window_centre_nt", "gc_skew")}
                note="Positive values mean more G than C on this strand. Calculated per window with Biopython GC_skew.">
                <LineChart x={res.gc_skew.x} y={res.gc_skew.y} yLabel="GC skew" xLabel="nt" color="#C8811A"
                  refLines={[{ y: 0, label: "0" }]} />
              </ChartCard>
              <ChartCard title="Cumulative GC skew" file={`${name}_cumulative_gc_skew`}
                csv={seriesCsv(res.gc_skew_cumulative, "window_centre_nt", "cumulative_gc_skew")}
                note="In bacterial genomes, the minimum and maximum often mark the replication origin and terminus.">
                <LineChart x={res.gc_skew_cumulative.x} y={res.gc_skew_cumulative.y} yLabel="cumulative skew" xLabel="nt" color="#6B4FA0" />
              </ChartCard>
              <ChartCard title="Base composition (%)" file={`${name}_base_composition`} csv={barsCsv(res.composition, "base")}>
                <BarChart data={res.composition} colors={BASE_COLORS} unit="%" />
              </ChartCard>
              <ChartCard title="Dinucleotide frequencies (%)" file={`${name}_dinucleotides`} csv={barsCsv(res.dinucleotides, "dinucleotide")}
                note="CpG (CG) is often depleted in vertebrate DNA.">
                <BarChart data={res.dinucleotides} unit="%" />
              </ChartCard>
            </>
          )}

          {res.kind === "protein" && (
            <>
              {res.hydropathy ? (
                <ChartCard title="Kyte–Doolittle hydropathy plot" file={`${name}_hydropathy`}
                  csv={seriesCsv(res.hydropathy, "residue", "hydropathy")}
                  note={`Window of ${res.hydropathy.window} residues. Peaks above 1.6 (window 19) suggest transmembrane segments; positive = hydrophobic.`}>
                  <LineChart x={res.hydropathy.x} y={res.hydropathy.y} yLabel="hydropathy" xLabel="residue"
                    refLines={[{ y: 0, label: "0" }, { y: 1.6, label: "1.6" }]} />
                </ChartCard>
              ) : <p className="small">The sequence is too short for a hydropathy plot.</p>}
              {res.charge_curve && (
                <ChartCard title="Net charge vs pH" file={`${name}_charge_curve`}
                  csv={seriesCsv(res.charge_curve, "pH", "net_charge")}
                  note={`The curve crosses zero at the isoelectric point (pI ${res.isoelectric_point}).`}>
                  <LineChart x={res.charge_curve.x} y={res.charge_curve.y} yLabel="net charge" xLabel="pH" color="#1F6FB2"
                    refLines={[{ y: 0, label: "0" }]} />
                </ChartCard>
              )}
              <ChartCard title="Amino-acid composition (%)" file={`${name}_aa_composition`} csv={barsCsv(res.composition, "amino_acid")}>
                <BarChart data={res.composition} unit="%" />
              </ChartCard>
            </>
          )}

          <div style={{ marginTop: 14 }}>
            <AddToReport build={() => ({
              title: `Visualisation — ${res.seq_id}`,
              kind: res.kind === "dna" ? "DNA visualisation" : "Protein visualisation",
              computed: res.kind === "dna"
                ? mdTable([
                    ["Length (nt)", res.length], ["GC content (%)", res.gc_percent], ["Window (nt)", res.window],
                    ["GC % min–max", `${Math.min(...res.gc_window!.y)} – ${Math.max(...res.gc_window!.y)}`],
                    ["Cumulative GC skew min at (nt)", res.gc_skew_cumulative!.x[res.gc_skew_cumulative!.y.indexOf(Math.min(...res.gc_skew_cumulative!.y))]],
                    ["Cumulative GC skew max at (nt)", res.gc_skew_cumulative!.x[res.gc_skew_cumulative!.y.indexOf(Math.max(...res.gc_skew_cumulative!.y))]],
                    ...res.composition.map((c) => [`${c.label} (%)`, c.value] as [string, number]),
                  ])
                : mdTable([
                    ["Length (aa)", res.length], ["Isoelectric point", res.isoelectric_point],
                    ...(res.hydropathy ? [["Hydropathy window", res.hydropathy.window], ["Max hydropathy", Math.max(...res.hydropathy.y)], ["Min hydropathy", Math.min(...res.hydropathy.y)]] as [string, number][] : []),
                  ]),
              software: res.software,
              ai_text: "", ai_model: "", sources: [],
            })} />
          </div>
        </>
      )}
    </>
  );
}
