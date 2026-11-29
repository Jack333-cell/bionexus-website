"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Label from "../../components/Label";
import { ErrorBox } from "../components";
import { type ReportItem, api, loadBasket, saveBasket } from "../lib";

export default function ReportPage() {
  const [items, setItems] = useState<ReportItem[]>([]);
  const [title, setTitle] = useState("BioNexus analysis report");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState<"" | "pdf" | "md">("");
  const [err, setErr] = useState<Error | null>(null);

  useEffect(() => { setItems(loadBasket()); }, []);

  async function download(format: "pdf" | "md") {
    setBusy(format); setErr(null);
    try {
      const blob = await api<Blob>("report", {
        json: { title, author, format, items: items.map(({ id: _id, ...rest }) => rest) },
      });
      const fileName = `bionexus_report.${format}`;
      const appBridge = (window as unknown as { BioNexusDownloads?: { save: (d: string, n: string, m: string) => void } }).BioNexusDownloads;
      if (appBridge) {
        // Inside the BioNexus Android app: hand the file to the app, which saves it to Downloads.
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onloadend = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error("Could not read the report file"));
          fr.readAsDataURL(blob);
        });
        appBridge.save(dataUrl, fileName, blob.type || "application/octet-stream");
        setBusy("");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  const update = (next: ReportItem[]) => { setItems(next); saveBasket(next); };

  return (
    <>
      <h1 className="tools-title">📑 Report</h1>
      {items.length === 0 ? (
        <div className="panel">
          <p>Your report is empty.</p>
          <p className="small">Run an analysis and tap <b>“Add to my report”</b>. Items stay on this device until you remove them.</p>
          <Link href="/tools/dna" className="btn btn-primary">Start with DNA analysis</Link>
        </div>
      ) : (
        <>
          <div className="panel settings-grid">
            <label>Report title<input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>
            <label>Prepared by (optional)<input className="input" value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} /></label>
          </div>
          {items.map((it, i) => (
            <div className="panel report-item" key={it.id}>
              <div>
                <strong>{i + 1}. {it.title}</strong> <span className="small">· {it.kind}</span>
                <div className="row-wrap" style={{ marginTop: 6 }}>
                  {it.computed && <Label kind="computed" />}
                  {it.ai_text && <Label kind="ai" />}
                  {it.sources.length > 0 && <Label kind="data">Source cited</Label>}
                </div>
              </div>
              <div className="row-wrap">
                <button className="btn btn-outline btn-sm" disabled={i === 0} aria-label="Move up"
                  onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; update(n); }}>↑</button>
                <button className="btn btn-outline btn-sm" onClick={() => update(items.filter((x) => x.id !== it.id))}>Remove</button>
              </div>
            </div>
          ))}
          <ErrorBox error={err} />
          <div className="row-wrap" style={{ margin: "16px 0 40px" }}>
            <button className="btn btn-primary" disabled={!!busy} onClick={() => download("pdf")}>{busy === "pdf" ? "Building…" : "⬇ Download PDF"}</button>
            <button className="btn btn-outline" disabled={!!busy} onClick={() => download("md")}>{busy === "md" ? "Building…" : "⬇ Download Markdown"}</button>
            <button className="btn btn-outline" onClick={() => { if (confirm("Remove all items from this report?")) update([]); }}>Clear report</button>
          </div>
          <p className="small">Computed results and AI explanations are kept in separate, labelled sections, with software versions recorded.</p>
        </>
      )}
    </>
  );
}
