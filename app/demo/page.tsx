import type { Metadata } from "next";
import DnaDemo from "../components/DnaDemo";
import { site } from "../lib/site";

export const metadata: Metadata = {
  title: { absolute: "Live DNA Demo — Try Sequence Analysis Free, No Sign-Up | BioNexus" },
  description:
    "Try BioNexus straight away: paste a DNA sequence and see GC content, base composition, open reading frames and the reverse complement computed in your browser. No account needed.",
  keywords: ["DNA analysis demo", "try bioinformatics online", "free DNA tool no signup", "GC content demo"],
  alternates: { canonical: "/demo" },
  openGraph: { title: "Live DNA Demo — Try Sequence Analysis Free, No Sign-Up", description: "Try BioNexus straight away: paste a DNA sequence and see GC content, base composition, open reading frames and the reverse complement computed in your browser. No account needed.", url: "/demo", type: "website", images: ["/opengraph-image"] },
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
            <a href={site.appUrl} className="btn btn-primary btn-sm">Open the full DNA tool</a>
          </p>
        </div>
      </section>
    </>
  );
}
