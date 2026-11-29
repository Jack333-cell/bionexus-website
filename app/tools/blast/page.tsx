"use client";

import { useEffect, useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, AiPanel, ErrorBox, Metric, saveBlob } from "../components";
import { api, mdTable } from "../lib";

type Program = "blastn" | "blastp" | "blastx" | "tblastn";
const PROGRAMS: Record<Program, { query: "dna" | "protein"; title: string; dbs: [string, string][] }> = {
  blastn: { query: "dna", title: "Nucleotide → nucleotide", dbs: [["core_nt", "Core nucleotide (core_nt)"], ["refseq_rna", "RefSeq RNA"], ["refseq_genomes", "RefSeq genomes"]] },
  blastp: { query: "protein", title: "Protein → protein", dbs: [["swissprot", "UniProtKB/Swiss-Prot (fast)"], ["refseq_protein", "RefSeq proteins"], ["pdb", "Protein Data Bank (PDB)"], ["nr", "Non-redundant proteins (nr — slower)"]] },
  blastx: { query: "dna", title: "Translated nucleotide → protein", dbs: [["swissprot", "UniProtKB/Swiss-Prot (fast)"], ["refseq_protein", "RefSeq proteins"], ["nr", "Non-redundant proteins (nr — slower)"]] },
  tblastn: { query: "protein", title: "Protein → translated nucleotide", dbs: [["core_nt", "Core nucleotide (core_nt)"], ["refseq_rna", "RefSeq RNA"]] },
};
const EXAMPLES: Record<"dna" | "protein", string> = {
  dna: `>insulin_cds_fragment (example)
ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGCGGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGG`,
  protein: `>P01308 insulin (example)
MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN`,
};
const KEY = "bionexus-blast-job";

type Hit = {
  accession: string; title: string; organism: string; length: number; evalue: number; bit_score: number;
  identity_pct: number; positives_pct: number; gaps: number; align_length: number; query_cover_pct: number;
  query_range: [number, number]; subject_range: [number, number]; alignment: { query: string; match: string; subject: string };
};
type BlastResult = {
  status: "READY"; rid: string; program: string; version: string; database: string; query_id: string; query_def: string;
  query_length: number; hits: Hit[]; hit_count: number; ncbi_url: string;
};
type Job = { rid: string; program: Program; database: string; submitted: number; nextCheck: number };

const fmtE = (e: number) => (e === 0 ? "0" : e < 0.001 ? e.toExponential(1) : e.toPrecision(2));
const ncbiLink = (acc: string, program: string) =>
  `https://www.ncbi.nlm.nih.gov/${program === "blastn" || program === "tblastn" ? "nuccore" : "protein"}/${encodeURIComponent(acc)}`;

export default function BlastPage() {
  const [program, setProgram] = useState<Program>("blastn");
  const [database, setDatabase] = useState("core_nt");
  const [text, setText] = useState(EXAMPLES.dna);
  const [expect, setExpect] = useState(0.05);
  const [job, setJob] = useState<Job | null>(null);
  const [res, setRes] = useState<BlastResult | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const checking = useRef(false);

  // Resume a search started earlier in this browser.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) {
        const j = JSON.parse(saved) as Job;
        if (Date.now() - j.submitted < 30 * 3600 * 1000) { setJob(j); setProgram(j.program); setDatabase(j.database); }
        else localStorage.removeItem(KEY);
      }
    } catch { /* storage unavailable */ }
  }, []);

  function persist(j: Job | null) {
    setJob(j);
    try { if (j) localStorage.setItem(KEY, JSON.stringify(j)); else localStorage.removeItem(KEY); } catch { /* ignore */ }
  }

  // Tick once a second; check NCBI when the job's next check time arrives (never more than once a minute).
  useEffect(() => {
    if (!job || res) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [job, res]);

  useEffect(() => {
    if (!job || res || checking.current || now < job.nextCheck) return;
    checking.current = true;
    (async () => {
      try {
        const r = await api<BlastResult | { status: "WAITING"; wait: number }>(`blast/${job.rid}`);
        if (r.status === "READY") { setRes(r as BlastResult); persist(null); }
        else persist({ ...job, nextCheck: Date.now() + Math.max(60, (r as { wait: number }).wait) * 1000 });
      } catch (e) {
        setErr(e as Error); persist(null);
      }
      checking.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, job, res]);

  function choose(p: Program) {
    const q = PROGRAMS[program].query;
    setProgram(p); setDatabase(PROGRAMS[p].dbs[0][0]);
    if (PROGRAMS[p].query !== q && (text === EXAMPLES[q] || !text.trim())) setText(EXAMPLES[PROGRAMS[p].query]);
  }

  async function submit() {
    setBusy(true); setErr(null); setRes(null);
    try {
      const r = await api<{ rid: string; wait: number }>("blast", { json: { text, program, database, expect } });
      persist({ rid: r.rid, program, database, submitted: Date.now(), nextCheck: Date.now() + r.wait * 1000 });
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  }

  const elapsed = job ? Math.floor((now - job.submitted) / 1000) : 0;
  const nextIn = job ? Math.max(0, Math.ceil((job.nextCheck - now) / 1000)) : 0;

  function hitsCsv(r: BlastResult) {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    return ["accession,description,organism,length,evalue,bit_score,identity_pct,query_cover_pct,gaps,align_length,query_start,query_end,subject_start,subject_end",
      ...r.hits.map((h) => [h.accession, esc(h.title), esc(h.organism), h.length, h.evalue, h.bit_score, h.identity_pct,
        h.query_cover_pct, h.gaps, h.align_length, ...h.query_range, ...h.subject_range].join(","))].join("\n");
  }

  return (
    <>
      <h1 className="tools-title">🔎 BLAST similarity search</h1>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>
          Searches run on NCBI&apos;s BLAST servers. BioNexus submits your query and shows the hits; numbers come from NCBI.
        </p>
        <div className="row-wrap" style={{ marginBottom: 10 }}>
          {(Object.keys(PROGRAMS) as Program[]).map((p) => (
            <button key={p} className={`btn btn-sm ${program === p ? "btn-primary" : "btn-outline"}`} onClick={() => choose(p)}
              title={PROGRAMS[p].title} disabled={!!job}>{p}</button>
          ))}
        </div>
        <p className="small" style={{ marginTop: 0 }}>{PROGRAMS[program].title} · query must be {PROGRAMS[program].query === "dna" ? "DNA/RNA" : "protein"}</p>
        <label className="field-label" htmlFor="q">Query sequence or FASTA <Label kind="data">Input</Label></label>
        <textarea id="q" className="seq-input" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} disabled={!!job} />
        <div className="settings-grid">
          <label>Database
            <select value={database} onChange={(e) => setDatabase(e.target.value)} disabled={!!job}>
              {PROGRAMS[program].dbs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>E-value threshold
            <input className="input" type="number" min={0.000001} max={1000} step="any" value={expect}
              onChange={(e) => setExpect(Number(e.target.value))} disabled={!!job} />
          </label>
        </div>
        <div className="row-wrap" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" disabled={busy || !!job || !text.trim()} onClick={submit}>{busy ? "Submitting…" : "Run BLAST"}</button>
          <button className="btn btn-outline" disabled={!!job} onClick={() => setText(EXAMPLES[PROGRAMS[program].query])}>Example</button>
          <button className="btn btn-outline" disabled={!!job} onClick={() => { setText(""); setRes(null); }}>Clear</button>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>
          Fair use: 10 searches per hour per person. Large projects should use stand-alone BLAST+.
        </p>
      </div>

      <ErrorBox error={err} />

      {job && !res && (
        <div className="panel" style={{ marginTop: 14 }} aria-live="polite">
          <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>⏳ Searching {job.database} with {job.program}…</h3>
          <p className="small">
            Request ID <code>{job.rid}</code> · running for {Math.floor(elapsed / 60)}m {elapsed % 60}s ·
            {checking.current ? " checking now…" : ` next check in ${nextIn}s`}
          </p>
          <p className="small">
            Most searches finish in 1–5 minutes; busy periods at NCBI can take longer. NCBI asks that each search is checked at
            most once a minute. You can leave this page — the search resumes when you come back (in this browser).
          </p>
          <div className="row-wrap">
            <a className="btn btn-outline btn-sm" href={`https://blast.ncbi.nlm.nih.gov/Blast.cgi?CMD=Get&RID=${job.rid}`} target="_blank" rel="noopener">Open on NCBI</a>
            <button className="btn btn-outline btn-sm" onClick={() => persist(null)}>Stop waiting</button>
          </div>
        </div>
      )}

      {res && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="data">Database · NCBI {res.version}</Label>
            <div className="metric-grid">
              <Metric label="Hits" value={res.hit_count} />
              <Metric label="Query length" value={res.query_length} />
              <Metric label="Best E-value" value={res.hits[0] ? fmtE(res.hits[0].evalue) : "—"} />
              <Metric label="Best identity" value={res.hits[0] ? `${res.hits[0].identity_pct}%` : "—"} />
            </div>
            <p className="small">Database: {res.database} · RID {res.rid} · <a href={res.ncbi_url} target="_blank" rel="noopener">full results on NCBI</a> (kept ~36 h)</p>
            <div className="row-wrap">
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([hitsCsv(res)], { type: "text/csv" }), `blast_${res.rid}.csv`)}>Download hits (CSV)</button>
              <button className="btn btn-outline btn-sm" onClick={() => { setRes(null); setErr(null); }}>New search</button>
            </div>
          </div>

          {res.hits.length === 0 ? (
            <div className="panel" style={{ marginTop: 14 }}>
              <p style={{ margin: 0 }}>No significant hits at E-value ≤ {expect}. Try a larger database, a higher E-value, or blastx/tblastn.</p>
            </div>
          ) : (
            <div className="panel" style={{ marginTop: 14 }}>
              <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Hits</h3>
              <div style={{ display: "grid", gap: 8 }}>
                {res.hits.map((h, i) => (
                  <details key={h.accession + i} className="paper">
                    <summary>
                      <b>{i + 1}. {h.title}</b>
                      <div className="small">
                        E {fmtE(h.evalue)} · identity {h.identity_pct}% · query cover {h.query_cover_pct}% · bits {h.bit_score}
                      </div>
                      <div className="cover-bar" aria-hidden="true">
                        <span style={{
                          marginLeft: `${(Math.min(...h.query_range) - 1) / res.query_length * 100}%`,
                          width: `${(Math.abs(h.query_range[1] - h.query_range[0]) + 1) / res.query_length * 100}%`,
                          background: h.identity_pct >= 90 ? "#2E8B57" : h.identity_pct >= 70 ? "#C8811A" : "#C0392B",
                        }} />
                      </div>
                    </summary>
                    <p className="small">
                      <a href={ncbiLink(h.accession, res.program)} target="_blank" rel="noopener">{h.accession}</a>
                      {h.organism ? ` · ${h.organism}` : ""} · length {h.length.toLocaleString()} · aligned {h.align_length} · gaps {h.gaps}
                      · query {h.query_range[0]}–{h.query_range[1]} · subject {h.subject_range[0]}–{h.subject_range[1]}
                    </p>
                    <pre className="alignment">{`Query  ${h.alignment.query}\n       ${h.alignment.match}\nSbjct  ${h.alignment.subject}`}{h.align_length > 120 ? "\n…(first 120 columns)" : ""}</pre>
                  </details>
                ))}
              </div>
              <p className="small" style={{ marginBottom: 0 }}>
                Bar = part of your query covered by the best alignment (green ≥ 90% identity, orange ≥ 70%, red lower).
              </p>
            </div>
          )}

          {res.hits.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <AiPanel request={(context) => api("blast/explain", { json: { rid: res.rid, context } })} />
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <AddToReport build={() => ({
              title: `BLAST — ${res.query_def.slice(0, 60)}`,
              kind: "BLAST search",
              computed: mdTable([["Program", res.version], ["Database", res.database], ["Query length", res.query_length], ["Hits", res.hit_count], ["RID", res.rid]]) +
                "\n\n| # | Accession | Description | E-value | Identity | Query cover |\n|---|---|---|---|---|---|\n" +
                res.hits.slice(0, 10).map((h, i) => `| ${i + 1} | ${h.accession} | ${h.title.slice(0, 70).replace(/\|/g, "/")} | ${fmtE(h.evalue)} | ${h.identity_pct}% | ${h.query_cover_pct}% |`).join("\n"),
              software: `NCBI ${res.version} (results retrieved via the BLAST URL API, parsed with Biopython)`,
              ai_text: "", ai_model: "", sources: [res.ncbi_url],
            })} />
          </div>
        </>
      )}
    </>
  );
}
