"use client";

import { useState } from "react";
import { ErrorBox } from "../components";
import { api } from "../lib";

export type GeoSample = { gsm: string; title: string; characteristics: string };
export type GeoChoice = { gse: string; title: string; organism: string; source: string; sourceLabel: string; sourceUrl: string; samples: GeoSample[]; url: string };
type Hit = { accession: string; title: string; summary: string; type: string; n_samples: number; organism: string; date: string; url: string };
type Series = { accession: string; title: string; summary: string; organism: string; samples: GeoSample[]; sources: { id: string; label: string; url: string }[]; url: string };

/** Search NCBI GEO, pick a series and a data source (NCBI RNA-seq counts or a series matrix). */
export default function GeoPicker({ onChoose }: { onChoose: (c: GeoChoice) => void }) {
  const [q, setQ] = useState("");
  const [organism, setOrganism] = useState("Homo sapiens");
  const [rnaseq, setRnaseq] = useState(true);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [series, setSeries] = useState<Series | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<Error | null>(null);

  async function search(term = q) {
    if (!term.trim()) return;
    setBusy("Searching GEO…"); setErr(null); setSeries(null);
    try {
      const r = await api<{ results: Hit[] }>(`geo/search?q=${encodeURIComponent(term)}&organism=${encodeURIComponent(organism)}&rnaseq=${rnaseq}`);
      setHits(r.results);
      if (r.results.length === 1) await open(r.results[0].accession);
    } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  async function open(gse: string) {
    setBusy(`Reading ${gse}…`); setErr(null);
    try { setSeries(await api<Series>(`geo/${gse}`)); } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  return (
    <div>
      <form className="row-wrap" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Topic or GSE accession, e.g. SARS-CoV-2 cornea, GSE164073"
          value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search GEO" />
        <button className="btn btn-primary" type="submit" disabled={!q.trim() || !!busy}>Search GEO</button>
        <button className="btn btn-outline" type="button" onClick={() => { setQ("GSE164073"); search("GSE164073"); }}>Example</button>
      </form>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <label className="small">Organism{" "}
          <select value={organism} onChange={(e) => setOrganism(e.target.value)}>
            <option value="">Any</option><option>Homo sapiens</option><option>Mus musculus</option><option>Rattus norvegicus</option>
            <option>Danio rerio</option><option>Drosophila melanogaster</option><option>Arabidopsis thaliana</option>
          </select>
        </label>
        <label className="small"><input type="checkbox" checked={rnaseq} onChange={(e) => setRnaseq(e.target.checked)} /> RNA-seq only</label>
      </div>
      <ErrorBox error={err} />
      {busy && <p className="small">{busy}</p>}

      {hits && !series && (
        <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
          {hits.length === 0 && <p className="small">No GEO series match. Try broader words or untick “RNA-seq only”.</p>}
          {hits.map((h) => (
            <button key={h.accession} className="result-row" onClick={() => open(h.accession)}>
              <b>{h.accession}</b> · {h.title}
              <span className="small"><br />{h.n_samples} samples · <i>{h.organism}</i> · {h.type?.split(";")[0]} · {h.date}</span>
            </button>
          ))}
        </div>
      )}

      {series && (
        <div style={{ marginTop: 10 }}>
          {hits && hits.length > 1 && <button className="btn btn-outline btn-sm" onClick={() => setSeries(null)}>← Back to results</button>}
          <h3 style={{ fontSize: "1.05rem", margin: "10px 0 4px" }}>{series.accession} · {series.title}</h3>
          <p className="small"><i>{series.organism}</i> · {series.samples.length} samples · <a href={series.url} target="_blank" rel="noopener">open on GEO</a></p>
          <details><summary className="small">Study summary</summary><p className="small">{series.summary}</p></details>
          {series.sources.length === 0 ? (
            <p className="small">
              This series has no data BioNexus can load automatically (no NCBI-generated counts and no series matrix values).
              Download its supplementary files from GEO and upload the table instead.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
              <span className="small"><b>Choose the data to analyse:</b></span>
              {series.sources.map((s) => (
                <button key={s.id} className="btn btn-outline btn-sm" style={{ justifyContent: "flex-start", textAlign: "left" }}
                  onClick={() => onChoose({ gse: series.accession, title: series.title, organism: series.organism, source: s.id,
                    sourceLabel: s.label, sourceUrl: s.url, samples: series.samples, url: series.url })}>
                  {s.id === "counts" ? "🧬 " : "📋 "}{s.label}
                </button>
              ))}
              <span className="small">RNA-seq raw counts work with DESeq2. Series matrices hold normalised microarray values (use the t-test).</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
