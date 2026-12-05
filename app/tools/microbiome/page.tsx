"use client";

import { useMemo, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ChartCard, ErrorBox, Metric, ScatterChart, saveBlob } from "../components";
import { ApiError, mdTable } from "../lib";
import { GalaxyHandoff } from "../Handoff";

type Res = {
  n_samples: number; n_features: number; depth: number; depth_stats: { min: number; median: number; max: number }; dropped: string[];
  metadata_columns: string[]; group: string; samples: string[]; groups: string[] | null;
  alpha: ({ sample: string } & Record<string, number>)[]; alpha_tests: Record<string, { H: number; p_value: number }>;
  pcoa: Record<"bray_curtis" | "jaccard", { coords: number[][]; explained: number[] }>;
  permanova: Record<string, { pseudo_F?: number; p_value?: number; permutations?: number; groups?: number; n?: number; note?: string }>;
  taxa: { rank: string; taxa: string[]; groups: string[]; values: number[][] } | null; method: string;
};
const PALETTE = ["#1597a3", "#E67E22", "#6C3483", "#2E8B57", "#C0392B", "#1F618D", "#D4AC0D", "#7F8C8D", "#AF7AC5", "#45B39D", "#CCD1D1"];
const METRICS: [string, string][] = [["shannon", "Shannon (log₂)"], ["observed_features", "Observed features"], ["chao1", "Chao1"], ["simpson", "Simpson (1 − D)"], ["pielou_evenness", "Pielou evenness"]];

function StripChart({ values, groups, label }: { values: number[]; groups: string[]; label: string }) {
  const labs = [...new Set(groups)].sort();
  const W = 320, H = 200, L = 36, B = 30, T = 8;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const sy = (v: number) => H - B - ((v - min) / span) * (H - B - T);
  const bw = (W - L - 8) / labs.length;
  const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${label} by group`}>
      <line x1={L} y1={H - B} x2={W - 8} y2={H - B} className="axis" /><line x1={L} y1={T} x2={L} y2={H - B} className="axis" />
      {labs.map((g, gi) => {
        const v = values.filter((_, i) => groups[i] === g);
        const cx = L + bw * gi + bw / 2;
        return (
          <g key={g}>
            {v.map((x, i) => <circle key={i} cx={cx - bw * 0.25 + ((i * 37) % 100) / 100 * bw * 0.5} cy={sy(x)} r={1.6} fill={PALETTE[gi % PALETTE.length]} opacity={0.75} />)}
            <line x1={cx - bw * 0.3} x2={cx + bw * 0.3} y1={sy(median(v))} y2={sy(median(v))} stroke="#222" strokeWidth={1.2} />
            <text x={cx} y={H - B + 10} textAnchor="middle" className="chart-label">{g.slice(0, 14)} (n={v.length})</text>
          </g>
        );
      })}
      <text x={L - 3} y={T + 4} textAnchor="end" className="chart-label">{max.toFixed(1)}</text>
      <text x={L - 3} y={H - B} textAnchor="end" className="chart-label">{min.toFixed(1)}</text>
      <text x={9} y={(T + H - B) / 2} transform={`rotate(-90 9 ${(T + H - B) / 2})`} textAnchor="middle" className="chart-label" style={{ fontSize: 7 }}>{label}</text>
    </svg>
  );
}

function StackedBars({ taxa, groups, values }: { taxa: string[]; groups: string[]; values: number[][] }) {
  const W = 320, rowH = 18, L = 70, T = 4;
  const H = T + groups.length * rowH + 4;
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Relative abundance of top taxa per group">
        {groups.map((g, gi) => {
          let x = L;
          return (
            <g key={g}>
              <text x={L - 4} y={T + gi * rowH + 11} textAnchor="end" className="chart-label">{g.slice(0, 16)}</text>
              {values[gi].map((v, ti) => {
                const w = v * (W - L - 6); const r = <rect key={ti} x={x} y={T + gi * rowH} width={Math.max(0, w)} height={rowH - 4} fill={PALETTE[ti % PALETTE.length]}><title>{`${taxa[ti]}: ${(v * 100).toFixed(1)}%`}</title></rect>;
                x += w; return r;
              })}
            </g>
          );
        })}
      </svg>
      <div className="row-wrap small" style={{ marginTop: 4 }}>
        {taxa.map((t, i) => <span key={t}><span style={{ display: "inline-block", width: 10, height: 10, background: PALETTE[i % PALETTE.length], borderRadius: 2, verticalAlign: "middle" }} /> {t}</span>)}
      </div>
    </>
  );
}

export default function MicrobiomePage() {
  const [table, setTable] = useState<File | null>(null);
  const [meta, setMeta] = useState<File | null>(null);
  const [example, setExample] = useState<{ table: string; metadata: string; citation: string } | null>(null);
  const [group, setGroup] = useState("");
  const [depth, setDepth] = useState("");
  const [rank, setRank] = useState("genus");
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [metric, setMetric] = useState("shannon");
  const [dist, setDist] = useState<"bray_curtis" | "jaccard">("bray_curtis");

  const run = async (ex = example, g = group) => {
    setBusy(true); setErr(null); setRes(null);
    const f = new FormData();
    if (ex) { f.append("table_text", ex.table); f.append("metadata_text", ex.metadata); }
    else { if (table) f.append("table", table); if (meta) f.append("metadata", meta); }
    f.append("group", g); f.append("depth", depth || "0"); f.append("rank", rank);
    try {
      const r = await fetch("/api/py/microbiome", { method: "POST", body: f });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiError(body.error || `Something went wrong (${r.status}).`, r.status, body.details || "");
      setRes(body as Res);
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  };
  const loadExample = async () => {
    const ex = await (await fetch("/api/py/microbiome/example")).json();
    setExample(ex); setTable(null); setMeta(null); setGroup(ex.group); run(ex, ex.group);
  };

  const groups = res?.groups || res?.samples.map(() => "All samples") || [];
  const groupColors = useMemo(() => Object.fromEntries([...new Set(groups)].sort().map((g, i) => [g, PALETTE[i % PALETTE.length]])), [groups]);
  const pc = res?.pcoa[dist];

  return (
    <>
      <h1 className="tools-title">🦠 Microbiome diversity (QIIME 2-style)</h1>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>
          Upload a <b>feature table</b> (QIIME 2/BIOM TSV with features as rows and an optional <code>taxonomy</code> column, or a mothur <code>.shared</code> file)
          and <b>sample metadata</b> (TSV, first column = sample ID). BioNexus runs the QIIME 2 core-metrics steps: rarefaction, alpha and beta diversity, PCoA, PERMANOVA and taxa bar plots.
        </p>
        <div className="row-wrap">
          <label className="small">Feature table <input type="file" accept=".tsv,.txt,.shared,.csv" onChange={(e) => { setTable(e.target.files?.[0] || null); setExample(null); }} /></label>
          <label className="small">Metadata <input type="file" accept=".tsv,.txt" onChange={(e) => { setMeta(e.target.files?.[0] || null); setExample(null); }} /></label>
        </div>
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <label className="small">Group by column <input className="input" style={{ width: 140 }} value={group} onChange={(e) => setGroup(e.target.value)} placeholder="e.g. body-site" /></label>
          <label className="small">Rarefaction depth <input className="input" style={{ width: 100 }} value={depth} onChange={(e) => setDepth(e.target.value.replace(/\D/g, ""))} placeholder="auto" /></label>
          <label className="small">Taxa rank{" "}
            <select value={rank} onChange={(e) => setRank(e.target.value)}>{["phylum", "class", "order", "family", "genus"].map((r) => <option key={r}>{r}</option>)}</select>
          </label>
        </div>
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={busy || (!example && !table)} onClick={() => run()}>{busy ? "Analysing…" : "Run diversity analysis"}</button>
          <button className="btn btn-outline" onClick={loadExample}>Example: colorectal cancer gut microbiome (120 samples)</button>
        </div>
        {res && res.metadata_columns.length > 0 && <p className="small" style={{ marginBottom: 0 }}>Metadata columns: {res.metadata_columns.join(", ")}</p>}
        {example && <p className="small" style={{ marginBottom: 0 }}>Example data: {example.citation}</p>}
      </div>
      <ErrorBox error={err} />
      {res && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="computed">Computed · NumPy/SciPy (QIIME 2 core-metrics equivalents)</Label>
            <div className="metric-grid">
              <Metric label="Samples" value={`${res.n_samples - res.dropped.length} of ${res.n_samples}`} hint={res.dropped.length ? `Below depth: ${res.dropped.join(", ")}` : undefined} />
              <Metric label="Features" value={res.n_features.toLocaleString()} />
              <Metric label="Rarefied to" value={`${res.depth.toLocaleString()} reads`} hint={`Library sizes: min ${res.depth_stats.min}, median ${res.depth_stats.median}, max ${res.depth_stats.max}`} />
              {res.permanova.bray_curtis?.p_value !== undefined && <Metric label="PERMANOVA (Bray-Curtis)" value={`F = ${res.permanova.bray_curtis.pseudo_F}, p = ${res.permanova.bray_curtis.p_value}`} />}
            </div>
            <p className="small" style={{ marginBottom: 0 }}><b>Method.</b> {res.method}</p>
          </div>

          <ChartCard title="Alpha diversity" file={`alpha_${metric}`}
            note={res.alpha_tests[metric] ? `Kruskal-Wallis across ${res.group}: H = ${res.alpha_tests[metric].H}, p = ${res.alpha_tests[metric].p_value}. Bar = median.` : "Each dot is a sample; bar = median."}
            csv={["sample," + METRICS.map((m) => m[0]).join(",") + ",group", ...res.alpha.map((a, i) => [a.sample, ...METRICS.map((m) => a[m[0]]), groups[i]].join(","))].join("\n")}>
            <div className="row-wrap" style={{ marginBottom: 6 }}>
              {METRICS.map(([k, l]) => <button key={k} className={`btn btn-sm ${metric === k ? "btn-primary" : "btn-outline"}`} onClick={() => setMetric(k)}>{l}</button>)}
            </div>
            <StripChart values={res.alpha.map((a) => a[metric])} groups={groups} label={METRICS.find((m) => m[0] === metric)![1]} />
          </ChartCard>

          {pc && (
            <ChartCard title="Beta diversity (PCoA)" file={`pcoa_${dist}`}
              note={`${dist === "bray_curtis" ? "Bray-Curtis" : "Jaccard"} distances. ${res.permanova[dist]?.p_value !== undefined ? `PERMANOVA by ${res.group}: pseudo-F = ${res.permanova[dist].pseudo_F}, p = ${res.permanova[dist].p_value} (${res.permanova[dist].permutations} permutations).` : ""}`}
              csv={["sample,PC1,PC2,group", ...res.samples.map((s, i) => `${s},${pc.coords[i][0]},${pc.coords[i][1]},${groups[i]}`)].join("\n")}>
              <div className="row-wrap" style={{ marginBottom: 6 }}>
                <button className={`btn btn-sm ${dist === "bray_curtis" ? "btn-primary" : "btn-outline"}`} onClick={() => setDist("bray_curtis")}>Bray-Curtis</button>
                <button className={`btn btn-sm ${dist === "jaccard" ? "btn-primary" : "btn-outline"}`} onClick={() => setDist("jaccard")}>Jaccard</button>
              </div>
              <ScatterChart points={res.samples.map((s, i) => ({ x: pc.coords[i][0], y: pc.coords[i][1], group: groups[i], label: s }))} colors={groupColors}
                xLabel={`PC1 (${(pc.explained[0] * 100).toFixed(1)}%)`} yLabel={`PC2 (${(pc.explained[1] * 100).toFixed(1)}%)`} radius={2.2} />
              <div className="row-wrap small">{Object.entries(groupColors).map(([g, c]) => <span key={g}><span style={{ display: "inline-block", width: 10, height: 10, background: c, borderRadius: 5 }} /> {g}</span>)}</div>
            </ChartCard>
          )}

          {res.taxa && (
            <ChartCard title={`Top 10 taxa (${res.taxa.rank})`} file={`taxa_${res.taxa.rank}`} note="Mean relative abundance after rarefaction. Hover a block for its percentage."
              csv={["group," + res.taxa.taxa.map((t) => `"${t}"`).join(","), ...res.taxa.groups.map((g, i) => [g, ...res.taxa!.values[i]].join(","))].join("\n")}>
              <StackedBars taxa={res.taxa.taxa} groups={res.taxa.groups} values={res.taxa.values} />
            </ChartCard>
          )}
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: "Microbiome diversity analysis", kind: "Microbiome (QIIME 2-style)",
              computed: mdTable([["Samples analysed", res.n_samples - res.dropped.length], ["Features", res.n_features], ["Rarefaction depth", res.depth],
                ...Object.entries(res.alpha_tests).map(([m, t]) => [`Kruskal-Wallis ${m}`, `H = ${t.H}, p = ${t.p_value}`] as [string, string]),
                ...Object.entries(res.permanova).filter(([, v]) => v.p_value !== undefined).map(([d, v]) => [`PERMANOVA ${d}`, `pseudo-F = ${v.pseudo_F}, p = ${v.p_value}`] as [string, string])]),
              software: "BioNexus (NumPy/SciPy): rarefaction, alpha/beta diversity, PCoA, PERMANOVA", ai_text: "", ai_model: "", sources: [],
            })} />
          </div>
        </>
      )}
      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Start from raw reads with QIIME 2</h3>
        <p className="small">Denoising (DADA2), taxonomy classification and phylogenetic metrics (Faith PD, UniFrac) need QIIME 2 itself. Download a ready-made workflow script that ends by
          exporting the feature table in the format this page reads.</p>
        <button className="btn btn-outline" onClick={async () => {
          const r = await fetch(`/api/py/microbiome/qiime2-script?group=${encodeURIComponent(group || "body-site")}&depth=${depth || 1000}`);
          saveBlob(await r.blob(), "qiime2_amplicon_workflow.sh");
        }}>Download QIIME 2 script</button>
      </div>
      <GalaxyHandoff tutorial="qiime2" note="usegalaxy.org and usegalaxy.eu run QIIME 2 for free, including DADA2 and taxonomy classifiers." />
    </>
  );
}
