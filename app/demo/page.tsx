import type { Metadata } from "next";
import DnaDemo from "../components/DnaDemo";
import { site } from "../lib/site";

export const metadata: Metadata = {
  title: "Live DNA demo",
  description: "Analyse a DNA sequence in your browser: GC content, composition, ORFs and reverse complement.",
};

export default function DemoPage() {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">Live demo</div>
          <h1>DNA sequence analysis</h1>
          <p>
            Paste a DNA sequence or FASTA record. The numbers are computed exactly in your browser; the explanation
            panel shows how BioNexus labels AI-written interpretation separately.
          </p>
        </div>
      </div>
      <section>
        <div className="container">
          <DnaDemo />
          <p style={{ marginTop: 24 }}>
            Want ORFs in all six frames, NCBI accessions, protein analysis, AI explanations and PDF reports?{" "}
            <a href={site.appUrl} className="btn btn-primary btn-sm" target="_blank" rel="noopener">Open the full BioNexus app ↗</a>
          </p>
        </div>
      </section>
    </>
  );
}
