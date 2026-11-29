"use client";

import { useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ErrorBox, Markdown } from "../components";
import { api } from "../lib";

type Paper = { pmid: string; title: string; journal: string; year: string; authors: string; abstract: string; doi: string; url: string };
type Summary = { text: string; model: string; provider: string; remaining: number };

function SummaryBlock({ title, text, source, abstractOnly }: { title: string; text: string; source: string; abstractOnly: boolean }) {
  const [sum, setSum] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  return (
    <div style={{ marginTop: 12 }}>
      <button className="btn btn-outline btn-sm" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try { setSum(await api<Summary>("summarise", { json: { title, text } })); } catch (e) { setErr(e as Error); }
        setBusy(false);
      }}>{busy ? "Summarising…" : "✨ Summarise & explain methods"}</button>
      <ErrorBox error={err} />
      {sum && (
        <div className="ai-output">
          <Label kind="ai">AI summary · verify against the paper</Label>
          {abstractOnly && <p className="small">Based on the abstract only — methods detail may be limited.</p>}
          <Markdown text={sum.text} />
          <p className="small">AI · {sum.provider} {sum.model} · {sum.remaining} AI requests left this hour</p>
          <AddToReport build={() => ({ title, kind: "Paper summary", computed: "", software: "",
            ai_text: sum.text, ai_model: `${sum.provider} ${sum.model}`, sources: [source] })} />
        </div>
      )}
    </div>
  );
}

export default function PapersPage() {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"relevance" | "pub_date">("relevance");
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [pdf, setPdf] = useState<{ title: string; text: string; pages: number; chars: number } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true); setErr(null);
    try { setPapers((await api<{ papers: Paper[] }>(`pubmed?q=${encodeURIComponent(q)}&n=10&sort=${sort}`)).papers); }
    catch (e2) { setErr(e2 as Error); }
    setBusy(false);
  }

  return (
    <>
      <h1 className="tools-title">📄 Paper assistant</h1>
      <form className="panel" onSubmit={search}>
        <label className="field-label" htmlFor="q">Search PubMed <Label kind="data">Database · NCBI</Label></label>
        <div className="row-wrap">
          <input id="q" className="input" style={{ flex: "1 1 240px" }} placeholder='e.g. "resmetirom" AND hepatocellular carcinoma'
            value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" style={{ maxWidth: 150 }} value={sort} onChange={(e) => setSort(e.target.value as "relevance")}>
            <option value="relevance">Relevance</option><option value="pub_date">Newest</option>
          </select>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
        </div>
      </form>
      <ErrorBox error={err} />

      {papers && (
        <div className="panel">
          <Label kind="data">{`PubMed · ${papers.length} result${papers.length === 1 ? "" : "s"}`}</Label>
          {papers.length === 0 && <p className="small">No papers found — try broader terms.</p>}
          {papers.map((p) => (
            <details key={p.pmid} className="paper">
              <summary><strong>{p.title}</strong> <span className="small">({p.journal}, {p.year})</span></summary>
              <p className="small">{p.authors} · <a href={p.url} target="_blank" rel="noopener">PMID {p.pmid}</a>{p.doi ? ` · doi:${p.doi}` : ""}</p>
              <p style={{ whiteSpace: "pre-wrap" }}>{p.abstract}</p>
              {p.abstract.length > 80 && (
                <SummaryBlock title={p.title} text={p.abstract} abstractOnly
                  source={`${p.authors} (${p.year}). ${p.title} ${p.journal}. PMID ${p.pmid}. ${p.url}`} />
              )}
            </details>
          ))}
        </div>
      )}

      <div className="panel">
        <label className="field-label">Or upload a paper (PDF, under 4 MB)</label>
        <p className="small" style={{ marginTop: 0 }}>Only upload papers you have the right to use. The text is sent to the AI provider for summarising.</p>
        <label className="btn btn-outline file-btn">{pdfBusy ? "Reading…" : "Choose PDF"}
          <input type="file" accept="application/pdf" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            setPdfBusy(true); setErr(null); setPdf(null);
            try {
              const fd = new FormData(); fd.append("file", f);
              setPdf(await api("pdf-text", { method: "POST", body: fd }));
            } catch (e2) { setErr(e2 as Error); }
            setPdfBusy(false);
          }} />
        </label>
        {pdf && (
          <>
            <p className="small">{pdf.title} · {pdf.pages} pages · {pdf.chars.toLocaleString()} characters extracted</p>
            <SummaryBlock title={pdf.title} text={pdf.text} abstractOnly={false} source={`Uploaded PDF: ${pdf.title}`} />
          </>
        )}
      </div>
    </>
  );
}
