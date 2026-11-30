"use client";

import { useState } from "react";
import Label from "../../components/Label";
import { ErrorBox, saveBlob } from "../components";
import { api } from "../lib";

type Pathway = { id: string; name: string; found: number; total: number; p: number; fdr: number; url: string };
type Term = { source: string; id: string; name: string; p: number; found: number; term_size: number; url: string };
type Result = {
  organism: string; genes_submitted: number;
  reactome: { pathways: Pathway[]; not_found?: number; browser_url?: string | null; version?: string; error?: boolean };
  go: { terms: Term[]; version?: string; error?: boolean };
  kegg_links: { gene: string; url: string }[]; errors: string[]; note: string;
};

export const ORGANISMS: [string, string][] = [
  ["hsapiens", "Human"], ["mmusculus", "Mouse"], ["rnorvegicus", "Rat"], ["drerio", "Zebrafish"],
  ["dmelanogaster", "Fruit fly"], ["scerevisiae", "Yeast"], ["athaliana", "Arabidopsis"],
];

export function guessOrganism(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("mus musculus") || n.includes("mouse")) return "mmusculus";
  if (n.includes("rattus") || n.includes("rat")) return "rnorvegicus";
  if (n.includes("danio")) return "drerio";
  if (n.includes("drosophila")) return "dmelanogaster";
  if (n.includes("saccharomyces")) return "scerevisiae";
  if (n.includes("arabidopsis")) return "athaliana";
  return "hsapiens";
}

const fmt = (x: number) => (x < 0.001 ? x.toExponential(1) : x.toPrecision(2));

/** Reactome pathway + Gene Ontology over-representation for the significant genes. */
export default function Enrichment({ up, down, background, defaultOrganism }: {
  up: string[]; down: string[]; background: string[]; defaultOrganism: string;
}) {
  const [which, setWhich] = useState<"all" | "up" | "down">("all");
  const [organism, setOrganism] = useState(defaultOrganism);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const genes = which === "up" ? up : which === "down" ? down : [...up, ...down];

  async function run() {
    setBusy(true); setErr(null);
    try {
      setRes(await api<Result>("enrich", { json: { genes, organism, background: background.length <= 60000 ? background : null } }));
    } catch (e) { setErr(e as Error); setRes(null); }
    setBusy(false);
  }

  function csv() {
    if (!res) return;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = ["source,id,name,genes_found,set_size,p_value,adjusted",
      ...res.reactome.pathways.map((p) => ["Reactome", p.id, esc(p.name), p.found, p.total, p.p, p.fdr].join(",")),
      ...res.go.terms.map((t) => [t.source, t.id, esc(t.name), t.found, t.term_size, "", t.p].join(","))];
    saveBlob(new Blob([rows.join("\n")], { type: "text/csv" }), "enrichment.csv");
  }

  return (
    <div className="panel" style={{ marginTop: 14 }}>
      <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Pathway & Gene Ontology enrichment</h3>
      <p className="small">Which biological pathways and functions are over-represented among your significant genes? Uses Reactome and the Gene Ontology (via g:Profiler), with all tested genes as the background.</p>
      <div className="row-wrap">
        {(["all", "up", "down"] as const).map((w) => (
          <button key={w} className={`btn btn-sm ${which === w ? "btn-primary" : "btn-outline"}`} onClick={() => setWhich(w)}>
            {w === "all" ? `All significant (${up.length + down.length})` : w === "up" ? `Up (${up.length})` : `Down (${down.length})`}
          </button>
        ))}
        <select value={organism} onChange={(e) => setOrganism(e.target.value)} aria-label="Organism">
          {ORGANISMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn btn-primary btn-sm" disabled={busy || genes.length < 3} onClick={run}>{busy ? "Running…" : "Run enrichment"}</button>
      </div>
      {genes.length < 3 && <p className="small">Need at least 3 significant genes — try relaxing the thresholds.</p>}
      <ErrorBox error={err} />
      {res && (
        <>
          <div style={{ marginTop: 12 }}><Label kind="data">Database · Reactome & Gene Ontology</Label></div>
          <h4 style={{ margin: "12px 0 4px" }}>Reactome pathways</h4>
          {res.reactome.pathways.length === 0 ? <p className="small">No pathways found{res.reactome.error ? " (Reactome didn't respond)" : ""}.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="data-table"><thead><tr><th>Pathway</th><th>Genes</th><th>p</th><th>FDR</th></tr></thead>
                <tbody>{res.reactome.pathways.slice(0, 20).map((p) => (
                  <tr key={p.id}><td><a href={p.url} target="_blank" rel="noopener">{p.name}</a></td><td>{p.found}/{p.total}</td><td>{fmt(p.p)}</td><td>{fmt(p.fdr)}</td></tr>
                ))}</tbody></table>
            </div>
          )}
          {res.reactome.browser_url && <p className="small"><a href={res.reactome.browser_url} target="_blank" rel="noopener">See these results on the Reactome pathway diagrams →</a></p>}
          <h4 style={{ margin: "12px 0 4px" }}>Gene Ontology</h4>
          {res.go.terms.length === 0 ? <p className="small">No significant GO terms{res.go.error ? " (g:Profiler didn't respond)" : ""}.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="data-table"><thead><tr><th>Aspect</th><th>Term</th><th>Genes</th><th>Adj. p</th></tr></thead>
                <tbody>{res.go.terms.slice(0, 25).map((t) => (
                  <tr key={t.id}><td>{t.source.replace("GO:", "")}</td><td><a href={t.url} target="_blank" rel="noopener">{t.name}</a></td><td>{t.found}/{t.term_size}</td><td>{fmt(t.p)}</td></tr>
                ))}</tbody></table>
            </div>
          )}
          <details style={{ marginTop: 8 }}>
            <summary className="small"><b>KEGG pathway maps for your genes</b> (opens the KEGG website)</summary>
            <p className="small">{res.kegg_links.slice(0, 80).map((k) => <a key={k.gene} href={k.url} target="_blank" rel="noopener" style={{ marginRight: 8 }}>{k.gene}</a>)}</p>
          </details>
          <div className="row-wrap" style={{ marginTop: 8 }}>
            <button className="btn btn-outline btn-sm" onClick={csv}>Download enrichment (CSV)</button>
          </div>
          <p className="small" style={{ marginBottom: 0 }}>{res.reactome.version} · {res.go.version}. Statistics computed by those services.</p>
        </>
      )}
    </div>
  );
}
