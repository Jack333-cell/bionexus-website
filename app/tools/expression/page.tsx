"use client";

import { useMemo, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, AiPanel, ChartCard, ErrorBox, Heatmap, Metric, ScatterChart, saveBlob } from "../components";
import type { ScatterPoint } from "../components";
import { api, mdTable } from "../lib";
import Enrichment, { guessOrganism } from "./Enrichment";
import GeoPicker, { type GeoChoice } from "./GeoPicker";
import CodeExport from "../CodeExport";
import { GalaxyHandoff } from "../Handoff";

const MAX_BYTES = 4 * 1024 * 1024;

type Columns = {
  gene: string[]; mean_control: (number | null)[]; mean_treatment: (number | null)[]; log2fc: (number | null)[];
  t: (number | null)[]; p: (number | null)[]; fdr: (number | null)[]; tested: boolean[]; call: string[];
};
type ExprResult = {
  genes_total: number; genes_tested: number; samples: string[]; control: string[]; treatment: string[];
  data_type_detected: string; data_type_used: string; thresholds: { log2fc: number; fdr: number; min_mean: number };
  up: number; down: number; columns: Columns; method: string; software: string; method_id: string;
  structure: null | { pca: { sample: string; group: string; pc1: number; pc2: number; cluster: number }[]; explained: number[];
    kmeans_ari: number; genes_used: number; correlation: number[][]; software: string };
  heatmap: { samples: string[]; groups: string[]; rows: { gene: string; z: (number | null)[] }[] };
};
type Role = "control" | "treatment" | "exclude";

const TYPE_LABEL: Record<string, string> = {
  counts: "Raw counts (RNA-seq)", log: "Log-scale values (e.g. log2 microarray, log2 TPM)", linear: "Linear values (e.g. TPM, FPKM, intensities)",
};
const COLORS = { up: "#C0392B", down: "#1F6FB2", ns: "#9aa7a5" };

function headerOf(text: string): string[] {
  const first = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] || "";
  const delim = first.includes("\t") ? "\t" : (first.split(";").length > first.split(",").length ? ";" : ",");
  return first.split(delim).map((h) => h.trim().replace(/^"|"$/g, ""));
}

function guessRoles(samples: string[], describe: (s: string) => string = (s) => s): Record<string, Role> {
  const ctrl = /(ctrl|control|untreat|vehicle|mock|\bwt\b|wild|normal|healthy|baseline|_0h|dmso|sham)/i;
  const roles: Record<string, Role> = {};
  const hits = samples.filter((s) => ctrl.test(describe(s)));
  samples.forEach((s, i) => {
    roles[s] = hits.length >= 2 && hits.length < samples.length - 1
      ? (ctrl.test(describe(s)) ? "control" : "treatment")
      : (i < samples.length / 2 ? "control" : "treatment");
  });
  return roles;
}

export default function ExpressionPage() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [dataType, setDataType] = useState("auto");
  const [fc, setFc] = useState(1);
  const [fdr, setFdr] = useState(0.05);
  const [res, setRes] = useState<ExprResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [filter, setFilter] = useState<"sig" | "up" | "down" | "all">("sig");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"upload" | "geo">("upload");
  const [geoSel, setGeoSel] = useState<GeoChoice | null>(null);
  const [method, setMethod] = useState<"welch" | "deseq2">("welch");

  const samples = useMemo(() => (mode === "geo" ? (geoSel?.samples.map((x) => x.gsm) ?? []) : (text ? headerOf(text).slice(1) : [])),
    [text, mode, geoSel]);
  const info = useMemo(() => Object.fromEntries((geoSel?.samples ?? []).map((x) => [x.gsm, x])), [geoSel]);
  const control = samples.filter((s) => roles[s] === "control");
  const treatment = samples.filter((s) => roles[s] === "treatment");

  function load(t: string, name: string) {
    setText(t); setFileName(name); setRes(null); setErr(null);
    setRoles(guessRoles(headerOf(t).slice(1)));
    const first = t.split(/\r?\n/, 3)[1] || "";
    setMethod(/^[^,\t;]+([,\t;]\d+)+\s*$/.test(first) ? "deseq2" : "welch");
  }

  function chooseGeo(c: GeoChoice) {
    setGeoSel(c); setFileName(c.gse); setRes(null); setErr(null);
    const d = (g: string) => { const x = c.samples.find((y) => y.gsm === g); return `${x?.title} ${x?.characteristics}`; };
    const r = guessRoles(c.samples.map((x) => x.gsm), d);
    // GEO series often hold several conditions: start with everything excluded except the first guess
    setRoles(r);
    setMethod(c.source === "counts" ? "deseq2" : "welch");
  }

  async function loadExample() {
    setErr(null);
    try {
      const r = await fetch("/api/py/expression/example");
      load(await r.text(), "simulated_example.csv");
    } catch { setErr(new Error("Couldn't load the example. Check your connection.")); }
  }

  async function run() {
    setBusy(true); setErr(null);
    try {
      setRes(await api<ExprResult>("expression", {
        json: { ...requestBase(), control, treatment, data_type: dataType, method, log2fc: fc, fdr },
      }));
      setFilter("sig"); setSearch("");
    } catch (e) { setErr(e as Error); setRes(null); }
    setBusy(false);
  }

  function requestBase() {
    return mode === "geo" && geoSel
      ? { geo: { gse: geoSel.gse, source: geoSel.source, organism: geoSel.organism } }
      : { text };
  }

  const view = useMemo(() => {
    if (!res) return null;
    const c = res.columns;
    const pts: ScatterPoint[] = [];
    const ma: ScatterPoint[] = [];
    c.gene.forEach((g, i) => {
      if (!c.tested[i] || c.log2fc[i] === null || c.p[i] === null) return;
      const group = c.call[i] || "ns";
      pts.push({ x: c.log2fc[i]!, y: -Math.log10(Math.max(c.p[i]!, 1e-300)), group, label: g });
      ma.push({ x: ((c.mean_control[i] ?? 0) + (c.mean_treatment[i] ?? 0)) / 2, y: c.log2fc[i]!, group, label: g });
    });
    const labelled = pts.filter((p) => p.group !== "ns").slice(0, 10);
    const rows: number[] = [];
    const q = search.trim().toLowerCase();
    for (let i = 0; i < c.gene.length && rows.length < 200; i++) {
      if (q && !c.gene[i].toLowerCase().includes(q)) continue;
      if (filter === "sig" && !c.call[i]) continue;
      if ((filter === "up" || filter === "down") && c.call[i] !== filter) continue;
      rows.push(i);
    }
    // p threshold line: largest p among significant genes, as −log10
    const sigP = c.p.filter((p, i) => c.call[i] && p !== null) as number[];
    const pLine = sigP.length ? -Math.log10(Math.max(...sigP)) : undefined;
    return { pts, ma, labelled, rows, pLine };
  }, [res, filter, search]);

  function fullCsv(): string {
    const c = res!.columns;
    const head = "gene,mean_control,mean_treatment,log2_fold_change,t_statistic,p_value,fdr_bh,tested,call";
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    return [head, ...c.gene.map((g, i) =>
      [esc(g), c.mean_control[i], c.mean_treatment[i], c.log2fc[i], c.t[i], c.p[i], c.fdr[i], c.tested[i], c.call[i]]
        .map((v) => (v === null ? "NA" : v)).join(","))].join("\n");
  }

  const ready = (mode === "geo" ? !!geoSel : !!text) && control.length >= 2 && treatment.length >= 2;
  const label = (s: string) => (info[s] ? `${s} · ${info[s].title}` : s);
  const sigGenes = useMemo(() => {
    if (!res) return { up: [] as string[], down: [] as string[], bg: [] as string[] };
    const c = res.columns;
    return {
      up: c.gene.filter((_, i) => c.call[i] === "up"), down: c.gene.filter((_, i) => c.call[i] === "down"),
      bg: c.gene.filter((_, i) => c.tested[i]),
    };
  }, [res]);
  const base = (fileName || "expression").replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_.-]/g, "_");

  return (
    <>
      <h1 className="tools-title">🔥 Gene expression analysis</h1>
      <div className="panel">
        <p style={{ marginTop: 0 }}>
          Compare two groups of samples (e.g. control vs treated) and find differentially expressed genes.
        </p>
        <div className="row-wrap" role="tablist" aria-label="Data source" style={{ marginBottom: 10 }}>
          <button role="tab" aria-selected={mode === "upload"} className={`btn btn-sm ${mode === "upload" ? "btn-primary" : "btn-outline"}`}
            onClick={() => { setMode("upload"); setRes(null); }}>Upload my table</button>
          <button role="tab" aria-selected={mode === "geo"} className={`btn btn-sm ${mode === "geo" ? "btn-primary" : "btn-outline"}`}
            onClick={() => { setMode("geo"); setRes(null); }}>Import from NCBI GEO</button>
        </div>
        {mode === "geo" ? (
          geoSel ? (
            <div>
              <p className="small" style={{ margin: 0 }}><b>{geoSel.gse}</b> · {geoSel.title}<br />{geoSel.sourceLabel} · <i>{geoSel.organism}</i></p>
              <button className="btn btn-outline btn-sm" style={{ marginTop: 8 }} onClick={() => { setGeoSel(null); setRes(null); }}>Choose another dataset</button>
            </div>
          ) : <GeoPicker onChoose={chooseGeo} />
        ) : (<>
        <p className="small">
          Upload a table with <b>genes in rows</b> and <b>samples in columns</b>: first column = gene IDs, first row = sample
          names. CSV, TSV or TXT, up to 4 MB and 40,000 genes. At least 2 replicates per group.
        </p>
        <div className="row-wrap">
          <label className="btn btn-primary file-btn">Upload table
            <input type="file" accept=".csv,.tsv,.txt,.tab" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              if (f.size > MAX_BYTES) { setErr(new Error(`${f.name} is ${(f.size / 1048576).toFixed(1)} MB — the limit is 4 MB. Filter out low-expressed genes or split the samples first.`)); return; }
              load(await f.text(), f.name);
            }} />
          </label>
          <button className="btn btn-outline" onClick={loadExample}>Load simulated example</button>
        </div>
        {fileName === "simulated_example.csv" && (
          <p className="small" style={{ marginBottom: 0 }}>
            The example is <b>simulated data</b> (300 made-up genes, 3 control + 3 treated, 30 genes changed on purpose) for
            trying the tool — not real biology.
          </p>
        )}
        </>)}
      </div>

      <ErrorBox error={err} />

      {samples.length > 0 && (
        <div className="panel" style={{ marginTop: 14 }}>
          <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>
            {fileName} · {samples.length} samples <Label kind="data">{mode === "geo" ? "Database" : "Input"}</Label>
          </h3>
          <p className="small">Assign each sample to a group; set the rest to Exclude. Fold change = treatment vs control.</p>
          {mode === "geo" && (
            <div className="row-wrap" style={{ marginBottom: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setRoles(Object.fromEntries(samples.map((s) => [s, "exclude" as Role])))}>Exclude all</button>
              <input className="input" style={{ maxWidth: 220 }} placeholder="Quick select, e.g. cornea" id="quick-filter" />
              <button className="btn btn-outline btn-sm" onClick={() => {
                const f = (document.getElementById("quick-filter") as HTMLInputElement).value.toLowerCase().trim();
                if (!f) return;
                const keep = samples.filter((s) => `${info[s]?.title} ${info[s]?.characteristics}`.toLowerCase().includes(f));
                setRoles({ ...Object.fromEntries(samples.map((s) => [s, "exclude" as Role])), ...guessRoles(keep, (g) => `${info[g]?.title} ${info[g]?.characteristics}`) });
              }}>Keep matching</button>
            </div>
          )}
          <div style={{ display: "grid", gap: 6 }}>
            {samples.map((s) => (
              <label key={s} className="small" style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {label(s)}{info[s]?.characteristics && <><br /><span style={{ opacity: 0.75 }}>{info[s].characteristics}</span></>}
                </span>
                <select value={roles[s] || "exclude"} onChange={(e) => setRoles({ ...roles, [s]: e.target.value as Role })}>
                  <option value="control">Control</option>
                  <option value="treatment">Treatment</option>
                  <option value="exclude">Exclude</option>
                </select>
              </label>
            ))}
          </div>
          <div className="settings-grid" style={{ marginTop: 12 }}>
            <label className="small">Statistical method
              <select value={method} onChange={(e) => setMethod(e.target.value as "welch" | "deseq2")} style={{ display: "block", marginTop: 4 }}>
                <option value="deseq2">DESeq2 (raw RNA-seq counts)</option>
                <option value="welch">Welch t-test (any normalised data, fast)</option>
              </select>
            </label>
            <label className="small">Data type
              <select value={dataType} onChange={(e) => setDataType(e.target.value)} style={{ display: "block", marginTop: 4 }}>
                <option value="auto">Detect automatically</option>
                <option value="counts">{TYPE_LABEL.counts}</option>
                <option value="log">{TYPE_LABEL.log}</option>
                <option value="linear">{TYPE_LABEL.linear}</option>
              </select>
            </label>
            <label className="small">|log2 fold change| ≥
              <input className="input" type="number" min={0} max={10} step={0.1} value={fc} onChange={(e) => setFc(Number(e.target.value))} />
            </label>
            <label className="small">FDR &lt;
              <input className="input" type="number" min={0.0001} max={1} step={0.01} value={fdr} onChange={(e) => setFdr(Number(e.target.value))} />
            </label>
          </div>
          <div className="row-wrap" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={!ready || busy} onClick={run}>
              {busy ? (method === "deseq2" ? "Running DESeq2 (1–3 min for a full genome)…" : "Analysing…") : "Run analysis"}
            </button>
            <span className="small">Control: {control.length} · Treatment: {treatment.length}</span>
          </div>
        </div>
      )}

      {res && view && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="computed">Computed · {res.software}</Label>
            <div className="metric-grid">
              <Metric label="Genes tested" value={`${res.genes_tested.toLocaleString()} / ${res.genes_total.toLocaleString()}`} />
              <Metric label="Up in treatment" value={<span style={{ color: COLORS.up }}>{res.up}</span>} />
              <Metric label="Down in treatment" value={<span style={{ color: COLORS.down }}>{res.down}</span>} />
              <Metric label="Data treated as" value={res.data_type_used} hint={TYPE_LABEL[res.data_type_used]} />
            </div>
            <p className="small" style={{ marginBottom: 0 }}><b>Method.</b> {res.method}</p>
            {res.data_type_used === "counts" && res.method_id !== "deseq2" && (
              <p className="small" style={{ marginBottom: 0 }}>
                ⚠ These are RNA-seq counts — choose the DESeq2 method for publication-grade results.
              </p>
            )}
          </div>

          <ChartCard title="Volcano plot" file={`${base}_volcano`}
            csv={["gene,log2_fold_change,neg_log10_p,call", ...view.pts.map((p) => `${p.label},${p.x},${p.y.toFixed(4)},${p.group}`)].join("\n")}
            note={`Red = up, blue = down (FDR < ${res.thresholds.fdr} and |log2FC| ≥ ${res.thresholds.log2fc}). Top significant genes are labelled.`}>
            <ScatterChart points={view.pts} colors={COLORS} xLabel="log2 fold change" yLabel="−log10 p"
              vLines={res.thresholds.log2fc > 0 ? [-res.thresholds.log2fc, res.thresholds.log2fc] : [0]}
              hLines={view.pLine ? [view.pLine] : []} labelled={view.labelled} />
          </ChartCard>

          <ChartCard title="MA plot" file={`${base}_ma_plot`}
            csv={["gene,mean_expression,log2_fold_change,call", ...view.ma.map((p) => `${p.label},${p.x.toFixed(4)},${p.y},${p.group}`)].join("\n")}
            note="Average expression (x) against log2 fold change (y). Changes at low expression are less reliable.">
            <ScatterChart points={view.ma} colors={COLORS} xLabel="mean expression (log scale)" yLabel="log2 fold change" hLines={[0]} />
          </ChartCard>

          {res.heatmap.rows.length > 0 && (
            <ChartCard title={`Heatmap — top ${res.heatmap.rows.length} genes by p-value`} file={`${base}_heatmap`}
              csv={["gene," + res.heatmap.samples.join(","), ...res.heatmap.rows.map((r) => [r.gene, ...r.z.map((z) => z ?? "NA")].join(","))].join("\n")}
              note="Each row is z-scored across samples: red = above the gene's average, blue = below. Bar on top: blue = control, orange = treatment.">
              <Heatmap rows={res.heatmap.rows} samples={res.heatmap.samples} groups={res.heatmap.groups} />
            </ChartCard>
          )}

          {res.structure && (
            <>
              <ChartCard title={`Sample PCA — PC1 ${res.structure.explained[0]}% · PC2 ${res.structure.explained[1] ?? 0}% of variance`}
                file={`${base}_pca`}
                csv={["sample,group,pc1,pc2,kmeans_cluster", ...res.structure.pca.map((p) => `${p.sample},${p.group},${p.pc1},${p.pc2},${p.cluster}`)].join("\n")}
                note={`Principal component analysis (scikit-learn) of the ${res.structure.genes_used} most variable genes. Blue = control, orange = treatment. ` +
                  `Unsupervised k-means (k = 2) ${res.structure.kmeans_ari > 0.8 ? "recovers your two groups" : res.structure.kmeans_ari > 0.3 ? "partly matches your groups" : "does not separate your groups — other factors (e.g. donor, batch) may dominate"} (adjusted Rand index ${res.structure.kmeans_ari}).`}>
                <ScatterChart points={res.structure.pca.map((p) => ({ x: p.pc1, y: p.pc2, group: p.group, label: info[p.sample]?.title || p.sample }))}
                  colors={{ control: "#1F6FB2", treatment: "#C8811A" }} xLabel="PC1" yLabel="PC2" radius={4}
                  labelled={res.structure.pca.map((p) => ({ x: p.pc1, y: p.pc2, group: p.group, label: (info[p.sample]?.title || p.sample).slice(0, 18) }))} />
              </ChartCard>
              <ChartCard title="Sample-to-sample correlation" file={`${base}_sample_correlation`}
                csv={["sample," + res.heatmap.samples.join(","), ...res.structure.correlation.map((row, i) => [res.heatmap.samples[i], ...row].join(","))].join("\n")}
                note="Pearson correlation of the most variable genes. Replicates of the same condition should correlate most strongly (red).">
                <Heatmap rows={res.structure.correlation.map((row, i) => ({ gene: (info[res.heatmap.samples[i]]?.title || res.heatmap.samples[i]), z: row }))}
                  samples={res.heatmap.samples.map((s) => info[s]?.title || s)} groups={res.heatmap.groups}
                  range={[Math.min(...res.structure.correlation.flat()), 1]} />
              </ChartCard>
            </>
          )}

          <Enrichment up={sigGenes.up} down={sigGenes.down} background={sigGenes.bg}
            defaultOrganism={guessOrganism(geoSel?.organism || "Homo sapiens")} />

          <div className="panel" style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>Results table</h3>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([fullCsv()], { type: "text/csv" }), `${base}_differential_expression.csv`)}>
                Download all results (CSV)
              </button>
            </div>
            <div className="row-wrap" style={{ marginTop: 10 }}>
              {(["sig", "up", "down", "all"] as const).map((f) => (
                <button key={f} className={`btn btn-sm ${filter === f ? "btn-primary" : "btn-outline"}`} onClick={() => setFilter(f)}>
                  {{ sig: "Significant", up: "Up", down: "Down", all: "All genes" }[f]}
                </button>
              ))}
              <input className="input" style={{ maxWidth: 180 }} placeholder="Search gene" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div style={{ overflowX: "auto", marginTop: 10 }}>
              <table className="data-table">
                <thead><tr><th>Gene</th><th>log2FC</th><th>p</th><th>FDR</th><th>Mean ctrl</th><th>Mean treat</th><th></th></tr></thead>
                <tbody>
                  {view.rows.map((i) => {
                    const c = res.columns;
                    return (
                      <tr key={c.gene[i] + i}>
                        <td><a href={`https://www.ncbi.nlm.nih.gov/gene/?term=${encodeURIComponent(c.gene[i])}`} target="_blank" rel="noopener">{c.gene[i]}</a></td>
                        <td>{c.log2fc[i] ?? "—"}</td><td>{c.p[i] ?? "—"}</td><td>{c.fdr[i] ?? "—"}</td>
                        <td>{c.mean_control[i] ?? "—"}</td><td>{c.mean_treatment[i] ?? "—"}</td>
                        <td style={{ color: c.call[i] === "up" ? COLORS.up : COLORS.down }}>{c.call[i] === "up" ? "▲ up" : c.call[i] === "down" ? "▼ down" : c.tested[i] ? "" : "not tested"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {view.rows.length === 0 && <p className="small">No genes match this filter.</p>}
              {view.rows.length === 200 && <p className="small">Showing the first 200 — download the CSV for all genes.</p>}
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <AiPanel request={(context) => api("expression/explain", {
              json: { ...requestBase(), control, treatment, data_type: dataType, method, log2fc: fc, fdr, context },
            })} />
          </div>

          <CodeExport analysis={{
            kind: "expression", method: res.method_id as "welch" | "deseq2", control: res.control, treatment: res.treatment,
            fdr: res.thresholds.fdr, log2fc: res.thresholds.log2fc, dataType: res.data_type_used,
            gse: mode === "geo" ? geoSel?.gse : undefined, source: mode === "geo" ? geoSel?.source : undefined,
            sourceUrl: mode === "geo" ? geoSel?.sourceUrl : undefined,
            file: mode === "geo" ? undefined : fileName,
          }} />

          <div style={{ marginTop: 14 }}>
            <AddToReport build={() => {
              const c = res.columns;
              const top = c.gene.map((g, i) => i).filter((i) => c.call[i]).slice(0, 15);
              return {
                title: `Differential expression — ${fileName}`,
                kind: "Gene expression",
                computed: mdTable([
                  ["Genes tested", `${res.genes_tested} of ${res.genes_total}`],
                  ["Control samples", res.control.join(", ")], ["Treatment samples", res.treatment.join(", ")],
                  ["Thresholds", `FDR < ${res.thresholds.fdr}, |log2FC| ≥ ${res.thresholds.log2fc}`],
                  ["Up / down", `${res.up} / ${res.down}`],
                ]) + "\n\n**Method.** " + res.method + "\n\n**Top significant genes**\n\n| Gene | log2FC | FDR |\n|---|---|---|\n" +
                  top.map((i) => `| ${c.gene[i]} | ${c.log2fc[i]} | ${c.fdr[i]} |`).join("\n"),
                software: res.software, ai_text: "", ai_model: "", sources: [],
              };
            }} />
          </div>
        </>
      )}
      <GalaxyHandoff tutorial="rnaseq" note="Start from raw FASTQ reads in Galaxy (quality control, alignment, featureCounts), then bring the count table back here for DESeq2, PCA and enrichment." />
    </>
  );
}
