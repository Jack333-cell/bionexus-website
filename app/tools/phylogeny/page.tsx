"use client";

import { useEffect, useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ChartCard, ErrorBox, Heatmap, Metric, saveBlob } from "../components";
import { api, mdTable } from "../lib";
import CodeExport from "../CodeExport";

// Real UniProt insulin precursors (human, mouse, rat, pig, cow, chicken, zebrafish), fetched live from NCBI.
const EXAMPLE_ACCS = "P01308 P01326 P01322 P01315 P01317 P67970 O73727";

type Layout = { nodes: { x: number; y: number; name: string; support: number | null; leaf: boolean }[];
  edges: { x1: number; y1: number; x2: number; y2: number; len: number }[]; leaves: number; max_x: number };
type TreeRes = {
  names: string[]; length: number; stype: "dna" | "protein"; alignment: { name: string; seq: string }[]; conservation: number[];
  identical_columns: number; identity_matrix: number[][]; distance_matrix: number[][]; newick: string; layout: Layout;
  method: string; mega: string; software: string;
};
type Job = { job: string; stype: "dna" | "protein"; n: number };

function TreeSvg({ layout }: { layout: Layout }) {
  const labelW = 120, W = 300, top = 12, row = 20;
  const H = top * 2 + (layout.leaves - 1) * row + 24;
  const sx = (x: number) => 8 + (x / (layout.max_x || 1)) * (W - labelW - 16);
  const sy = (y: number) => top + y * row;
  const scale = (() => { const t = layout.max_x / 4; const p = Math.pow(10, Math.floor(Math.log10(t || 1))); return Math.max(p, Math.round(t / p) * p); })();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Phylogenetic tree">
      {layout.edges.map((e, i) => (
        <g key={i} stroke="#24585e" strokeWidth={1.1} fill="none">
          <line x1={sx(e.x1)} y1={sy(e.y1)} x2={sx(e.x1)} y2={sy(e.y2)} />
          <line x1={sx(e.x1)} y1={sy(e.y2)} x2={sx(e.x2)} y2={sy(e.y2)} />
        </g>
      ))}
      {layout.nodes.map((n, i) => n.leaf ? (
        <text key={i} x={sx(n.x) + 3} y={sy(n.y) + 3} className="chart-label" style={{ fontSize: 9 }}>{n.name.replace(/_/g, " ").slice(0, 22)}</text>
      ) : n.support !== null ? (
        <text key={i} x={sx(n.x) - 2} y={sy(n.y) - 2.5} textAnchor="end" className="chart-label" style={{ fontSize: 7.5, fill: n.support >= 70 ? "#2E8B57" : "#C0392B" }}>{n.support}</text>
      ) : null)}
      <line x1={8} x2={sx(scale)} y1={H - 10} y2={H - 10} stroke="#333" strokeWidth={1} />
      <text x={(8 + sx(scale)) / 2} y={H - 2} textAnchor="middle" className="chart-label" style={{ fontSize: 6.5 }}>{scale}</text>
    </svg>
  );
}

const AA_COLORS: Record<string, string> = {
  A: "#80a0f0", I: "#80a0f0", L: "#80a0f0", M: "#80a0f0", F: "#80a0f0", W: "#80a0f0", V: "#80a0f0", C: "#f08080",
  K: "#f01505", R: "#f01505", E: "#c048c0", D: "#c048c0", N: "#15c015", Q: "#15c015", S: "#15c015", T: "#15c015",
  G: "#f09048", P: "#c0c000", H: "#15a4a4", Y: "#15a4a4",
};
const NT_COLORS: Record<string, string> = { A: "#5DAE7E", C: "#5B8FD1", G: "#E5A54B", T: "#D9625A", U: "#D9625A" };

export default function PhylogenyPage() {
  const [text, setText] = useState("");
  const [accs, setAccs] = useState("");
  const [db, setDb] = useState<"protein" | "nucleotide">("protein");
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState<"nj" | "upgma">("nj");
  const [model, setModel] = useState<"p" | "jc" | "poisson">("poisson");
  const [boot, setBoot] = useState(100);
  const [res, setRes] = useState<TreeRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (poll.current) clearTimeout(poll.current); }, []);

  async function fetchAccs(list = accs, database = db) {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ fasta: string; failed: string[] }>("phylo/fetch", {
        json: { accessions: list.split(/[\s,;]+/).filter(Boolean), db: database } });
      setText(r.fasta);
      if (r.failed.length) setErr(new Error(`Couldn't fetch: ${r.failed.join(", ")}`));
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  }

  async function buildTree(j: Job, m = method, mo = model, b = boot) {
    setStatus("Building tree…");
    try {
      setRes(await api<TreeRes>("phylo/tree", { json: { job: j.job, stype: j.stype, method: m, model: mo, bootstrap: b } }));
      setStatus("");
    } catch (e) { setErr(e as Error); setStatus(""); }
    setBusy(false);
  }

  async function check(j: Job, tries = 0) {
    try {
      const s = await api<{ status: string }>(`phylo/${j.job}/status`);
      if (s.status === "FINISHED") return buildTree(j);
      if (s.status !== "RUNNING" && s.status !== "QUEUED") throw new Error(`The alignment ended with status ${s.status}.`);
      setStatus(`Aligning ${j.n} sequences with Clustal Omega… (${tries * 4 + 4}s)`);
      poll.current = setTimeout(() => check(j, tries + 1), 4000);
    } catch (e) { setErr(e as Error); setStatus(""); setBusy(false); }
  }

  async function run() {
    setBusy(true); setErr(null); setRes(null);
    try {
      const j = await api<Job>("phylo/align", { json: { fasta: text } });
      setJob(j);
      const mo = j.stype === "dna" ? (model === "poisson" ? "jc" : model) : (model === "jc" ? "poisson" : model);
      setModel(mo);
      setStatus(`Aligning ${j.n} sequences with Clustal Omega…`);
      poll.current = setTimeout(() => check(j), 3000);
    } catch (e) { setErr(e as Error); setBusy(false); }
  }

  const colors = res?.stype === "dna" ? NT_COLORS : AA_COLORS;
  const alnFasta = res ? res.alignment.map((a) => `>${a.name}\n${a.seq}`).join("\n") + "\n" : "";

  return (
    <>
      <h1 className="tools-title">🌳 Phylogenetics (MEGA-style)</h1>
      <div className="panel">
        <p style={{ marginTop: 0 }}>Align sequences and build a phylogenetic tree — the core MEGA workflow, in your browser.</p>
        <label className="field-label" htmlFor="fa">Sequences in FASTA (3–60, DNA or protein) <Label kind="data">Input</Label></label>
        <textarea id="fa" className="seq-input" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)}
          placeholder={">species_1\nMALWMRLLPLL...\n>species_2\nMALWTRLLPLL...\n>species_3\n..."} />
        <div className="row-wrap">
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="…or NCBI accessions, e.g. P01308 P01325 P01315 P01317"
            value={accs} onChange={(e) => setAccs(e.target.value)} />
          <select value={db} onChange={(e) => setDb(e.target.value as "protein" | "nucleotide")} aria-label="Database">
            <option value="protein">Protein</option><option value="nucleotide">Nucleotide</option>
          </select>
          <button className="btn btn-outline" disabled={busy || !accs.trim()} onClick={() => fetchAccs()}>Fetch from NCBI</button>
        </div>
        <div className="row-wrap" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={run}>{busy ? "Working…" : "Align & build tree"}</button>
          <button className="btn btn-outline" disabled={busy} onClick={() => { setAccs(EXAMPLE_ACCS); setDb("protein"); fetchAccs(EXAMPLE_ACCS, "protein"); }}>Example (insulin, 7 species)</button>
          <label className="btn btn-outline file-btn">Upload FASTA
            <input type="file" accept=".fa,.fasta,.faa,.fna,.txt,.aln" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          </label>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>Alignment: Clustal Omega at EMBL-EBI. Distances and trees: Biopython. Export to MEGA, iTOL or FigTree.</p>
      </div>

      <ErrorBox error={err} />
      {status && <div className="panel" style={{ marginTop: 14 }} aria-live="polite"><p className="small" style={{ margin: 0 }}>⏳ {status}</p></div>}

      {res && job && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="computed">Computed · {res.software}</Label>
            <div className="metric-grid">
              <Metric label="Sequences" value={res.names.length} />
              <Metric label="Alignment length" value={`${res.length} ${res.stype === "dna" ? "nt" : "aa"}`} />
              <Metric label="Identical columns" value={`${res.identical_columns} (${Math.round(100 * res.identical_columns / res.length)}%)`} />
              <Metric label="Type" value={res.stype === "dna" ? "DNA" : "Protein"} />
            </div>
            <div className="settings-grid" style={{ marginTop: 10 }}>
              <label className="small">Tree method
                <select value={method} onChange={(e) => setMethod(e.target.value as "nj" | "upgma")} style={{ display: "block", marginTop: 4 }}>
                  <option value="nj">Neighbour-joining</option><option value="upgma">UPGMA</option>
                </select>
              </label>
              <label className="small">Distance model
                <select value={model} onChange={(e) => setModel(e.target.value as "p" | "jc" | "poisson")} style={{ display: "block", marginTop: 4 }}>
                  <option value="p">p-distance</option>
                  {res.stype === "dna" ? <option value="jc">Jukes–Cantor</option> : <option value="poisson">Poisson correction</option>}
                </select>
              </label>
              <label className="small">Bootstrap replicates
                <select value={boot} onChange={(e) => setBoot(Number(e.target.value))} style={{ display: "block", marginTop: 4 }}>
                  {[0, 100, 500, 1000].map((b) => <option key={b} value={b}>{b === 0 ? "None" : b}</option>)}
                </select>
              </label>
            </div>
            <button className="btn btn-outline btn-sm" style={{ marginTop: 10 }} disabled={busy}
              onClick={() => { setBusy(true); buildTree(job, method, model, boot); }}>Rebuild tree</button>
            <p className="small" style={{ marginBottom: 0 }}><b>Method.</b> {res.method}</p>
          </div>

          <ChartCard title="Phylogenetic tree" file="bionexus_tree" csv={res.newick}
            note={`Branch lengths in substitutions per site; scale bar shown. ${boot ? "Bootstrap support (%) at nodes — green ≥ 70." : ""} The CSV button downloads the Newick text.`}>
            <TreeSvg layout={res.layout} />
          </ChartCard>

          <div className="panel" style={{ marginTop: 14 }}>
            <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Multiple sequence alignment</h3>
            <div className="msa" role="region" aria-label="Alignment" tabIndex={0}>
              {res.alignment.map((a) => (
                <div key={a.name} className="msa-row">
                  <span className="msa-name">{a.name.slice(0, 16)}</span>
                  <span className="msa-seq">{a.seq.split("").map((ch, i) => (
                    <span key={i} style={{ background: res.conservation[i] >= 0.6 && ch !== "-" ? colors[ch] || "transparent" : "transparent",
                      opacity: res.conservation[i] >= 0.9 ? 1 : 0.75 }}>{ch}</span>
                  ))}</span>
                </div>
              ))}
              <div className="msa-row">
                <span className="msa-name">conservation</span>
                <span className="msa-seq">{res.conservation.map((c, i) => <span key={i}>{c === 1 ? "*" : c >= 0.8 ? ":" : c >= 0.6 ? "." : " "}</span>)}</span>
              </div>
            </div>
            <p className="small">Coloured where ≥ 60% of sequences agree. * = fully conserved column. Scroll sideways to see the whole alignment.</p>
          </div>

          <ChartCard title="Percent identity matrix" file="bionexus_identity"
            csv={["sequence," + res.names.join(","), ...res.identity_matrix.map((r, i) => [res.names[i], ...r].join(","))].join("\n")}
            note="Pairwise identity over aligned, non-gap positions.">
            <Heatmap rows={res.identity_matrix.map((r, i) => ({ gene: res.names[i], z: r }))} samples={res.names}
              groups={res.names.map(() => "control")} range={[Math.min(...res.identity_matrix.flat()), 100]} />
          </ChartCard>

          <div className="panel" style={{ marginTop: 14 }}>
            <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Export</h3>
            <div className="row-wrap">
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([res.newick + "\n"], { type: "text/plain" }), "bionexus_tree.nwk")}>Tree (Newick .nwk)</button>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([res.mega], { type: "text/plain" }), "bionexus_alignment.meg")}>Alignment for MEGA (.meg)</button>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([alnFasta], { type: "text/plain" }), "bionexus_alignment.fasta")}>Aligned FASTA</button>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([["," + res.names.join(","), ...res.distance_matrix.map((r, i) => [res.names[i], ...r].join(","))].join("\n")], { type: "text/csv" }), "bionexus_distances.csv")}>Distance matrix (CSV)</button>
            </div>
            <p className="small" style={{ marginBottom: 0 }}>Open the .meg file in MEGA (File → Open A File) to try maximum-likelihood trees; open the .nwk file in MEGA, iTOL or FigTree.</p>
          </div>

          <CodeExport analysis={{ kind: "phylogeny", fasta: text.trim(), seqType: res.stype, tree: method }} />

          <div style={{ marginTop: 14 }}>
            <AddToReport build={() => ({
              title: `Phylogenetic tree — ${res.names.length} sequences`, kind: "Phylogenetics",
              computed: mdTable([["Sequences", res.names.length], ["Alignment length", res.length], ["Identical columns", res.identical_columns]]) +
                `\n\n**Method.** ${res.method}\n\n**Newick.** \`${res.newick}\``,
              software: res.software, ai_text: "", ai_model: "", sources: [],
            })} />
          </div>
        </>
      )}
    </>
  );
}
