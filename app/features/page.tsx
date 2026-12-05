import type { Metadata } from "next";
import Link from "next/link";
import Icon from "../components/Icon";
import Label from "../components/Label";
import { features } from "../lib/content";

export const metadata: Metadata = {
  title: { absolute: "Features — 18 Free Bioinformatics Tools in One Platform | BioNexus" },
  description:
    "BLAST, DNA and protein analysis, RNA-seq with DESeq2, single-cell clustering, molecular docking, phylogenetics, microbiome diversity, AMR screening, variant annotation and AI models — all free and browser-based.",
  keywords: ["free bioinformatics tools", "online bioinformatics platform", "bioinformatics software list", "biotechnology analysis tools"],
  alternates: { canonical: "/features" },
  openGraph: { title: "Features — 18 Free Bioinformatics Tools in One Platform", description: "BLAST, DNA and protein analysis, RNA-seq with DESeq2, single-cell clustering, molecular docking, phylogenetics, microbiome diversity, AMR screening, variant annotation and AI models — all free and browser-based.", url: "/features", type: "website", images: ["/opengraph-image"] },
};

export default function FeaturesPage() {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">Features</div>
          <h1>What BioNexus does — and what does the work</h1>
          <p>Every feature names the scientific engine behind its numbers and labels its AI explanations.</p>
        </div>
      </div>
      <section>
        <div className="container" style={{ display: "grid", gap: 18 }}>
          {features.map((f) => (
            <article id={f.slug} key={f.slug} className="panel" style={{ display: "grid", gridTemplateColumns: "56px 1fr", gap: 18, scrollMarginTop: 90 }}>
              <div className="feature" style={{ padding: 0, border: 0, boxShadow: "none", background: "none" }}>
                <div className="icon"><Icon name={f.icon} /></div>
              </div>
              <div>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0, fontSize: "1.3rem" }}>{f.title}</h2>
                  <span className="status">{f.status}</span>
                </div>
                <p style={{ color: "var(--ink-2)", margin: "8px 0 12px" }}>{f.detail}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {f.labels.map((l) => <Label key={l} kind={l} />)}
                  <span className="small">Engine: <b>{f.engine}</b></span>
                </div>
                {f.status === "Live" && f.href && (
                  <Link href={f.href} className="btn btn-primary btn-sm" style={{ marginTop: 14 }}>Open {f.title}</Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
