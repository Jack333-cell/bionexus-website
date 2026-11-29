import type { Metadata } from "next";
import DnaDemo from "../components/DnaDemo";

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
        </div>
      </section>
    </>
  );
}
