import type { Metadata } from "next";
import Link from "next/link";
import { site } from "../lib/site";

export const metadata: Metadata = {
  title: { absolute: "About BioNexus — AI-Assisted Bioinformatics Built in Kenya | BioNexus" },
  description:
    "BioNexus is a free biotechnology and bioinformatics platform founded by Jack Odoyo Otieno. Computed results come from established scientific software; AI is used only to explain them, and is always labelled.",
  keywords: ["BioNexus", "bioinformatics Kenya", "African bioinformatics platform", "free biotechnology tools", "Jack Odoyo Otieno"],
  alternates: { canonical: "/about" },
  openGraph: { title: "About BioNexus — AI-Assisted Bioinformatics Built in Kenya", description: "BioNexus is a free biotechnology and bioinformatics platform founded by Jack Odoyo Otieno. Computed results come from established scientific software; AI is used only to explain them, and is always labelled.", url: "/about", type: "website", images: ["/opengraph-image"] },
};

export default function AboutPage() {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">About</div>
          <div className="brand-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark-transparent.png" width={96} height={96} alt="BioNexus logo: a DNA double helix with molecular nodes" />
            <p className="brand-name">BioNexus</p>
            <p className="brand-sub">AI-powered Biotechnology &amp; Bioinformatics Platform</p>
          </div>
          <h1>Connecting Bioinformatics. Empowering Intelligence.</h1>
          <p>BioNexus is an AI startup building tools for the biotechnology community.</p>
        </div>
      </div>
      <section>
        <div className="container prose">
          <h2>Why BioNexus</h2>
          <p>
            Biotechnology students and researchers increasingly need bioinformatics, but the tools are scattered
            across command lines, databases and statistics packages. General AI chatbots are easy to use, yet they
            can produce confident numbers that were never calculated.
          </p>
          <p>
            BioNexus brings the tools together in one web platform and draws a clear line: scientific software
            produces the results, and AI explains them. Every output is labelled, so you know what you can cite
            and what you should verify.
          </p>

          <h2>How it is built</h2>
          <ul>
            <li><b>Computation:</b> Python and Biopython for sequence and protein analysis; SciPy and statsmodels for statistics.</li>
            <li><b>Biological data:</b> NCBI databases, PubMed and BLAST.</li>
            <li><b>AI explanations:</b> the Gemini API with Groq as an automatic fallback during the beta, with an upgrade path to paid models.</li>
            <li><b>Platform:</b> this Next.js website, a Streamlit analysis app, Supabase for data and accounts, and Plotly for charts.</li>
          </ul>

          <h2>Founder</h2>
          <p>
            BioNexus was founded by {site.founder}, a biotechnology postgraduate with a background in laboratory
            science, working at the intersection of molecular biology, bioinformatics and AI.
          </p>

          <h2>Responsible use</h2>
          <p>
            BioNexus supports learning and research; it does not replace expert review, and it is not intended for
            clinical diagnosis. During early access, please avoid uploading confidential or patient-identifiable data.
          </p>

          <p style={{ marginTop: 32, display: "flex", gap: 12, flexWrap: "wrap" }}>
            <a href={site.appUrl} className="btn btn-primary">Use the tools</a>
            <Link href="/#waitlist" className="btn btn-outline">Get updates</Link>
          </p>
        </div>
      </section>
    </>
  );
}
