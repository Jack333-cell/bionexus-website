import type { Metadata } from "next";
import Link from "next/link";
import Label from "../components/Label";

export const metadata: Metadata = {
  title: { absolute: "Free Online Bioinformatics Tools — BLAST, RNA-seq, Docking, Single-cell" },
  description:
    "Eighteen free bioinformatics tools that run in your browser: BLAST, DNA and protein analysis, RNA-seq with DESeq2, single-cell clustering, molecular docking, phylogenetic trees, microbiome diversity, AMR screening, VCF annotation and AI protein models. No installation, no sign-up.",
  keywords: ["free bioinformatics tools online", "online bioinformatics software", "bioinformatics tools no installation", "web based bioinformatics", "free sequence analysis tools"],
  alternates: { canonical: "/tools" },
  openGraph: { title: "Free Online Bioinformatics Tools", description: "Eighteen bioinformatics tools that run in your browser — free, no sign-up.", url: "/tools", type: "website", images: ["/opengraph-image"] },
};

const tiles = [
  { href: "/tools/dna", icon: "🧬", title: "DNA analysis", text: "GC content, composition, Tm, translation, ORFs, NCBI accessions." },
  { href: "/tools/protein", icon: "🧪", title: "Protein analysis", text: "MW, pI, charge, instability, GRAVY, ε280, hydropathy." },
  { href: "/tools/blast", icon: "🔎", title: "BLAST search", text: "Find similar sequences in NCBI databases: blastn, blastp, blastx, tblastn." },
  { href: "/tools/databases", icon: "🗄️", title: "Databases", text: "UniProt, PDB, AlphaFold, InterPro (+ InterProScan), Ensembl & VEP, ClinVar, Reactome and PubChem." },
  { href: "/tools/variants", icon: "🔬", title: "Variant analysis (VCF)", text: "VCF statistics (Ti/Tv, types, genotypes), Ensembl VEP effects, GATK pipeline script." },
  { href: "/tools/expression", icon: "🔥", title: "Gene expression", text: "Upload or import from NCBI GEO; DESeq2 or t-test, PCA, Reactome & GO enrichment." },
  { href: "/tools/singlecell", icon: "🧫", title: "Single-cell RNA-seq", text: "Seurat/Scanpy workflow: QC, Leiden clusters, t-SNE, marker genes, cell-type prediction." },
  { href: "/tools/phylogeny", icon: "🌳", title: "Phylogenetics", text: "Clustal Omega alignment, NJ/UPGMA trees with bootstrap; export to MEGA." },
  { href: "/tools/docking", icon: "⚗️", title: "Molecular docking", text: "AutoDock Vina in your browser: PDB receptor + PubChem ligand, poses in 3D." },
  { href: "/tools/amr", icon: "💊", title: "AMR genes", text: "Screen plasmids, contigs or proteins for resistance, virulence and stress genes (NCBI AMRFinderPlus data)." },
  { href: "/tools/microbiome", icon: "🦠", title: "Microbiome diversity", text: "QIIME 2-style alpha/beta diversity, PCoA, PERMANOVA and taxa bar plots from a feature table." },
  { href: "/tools/visualise", icon: "📊", title: "Visualisation", text: "GC content & skew, hydropathy, charge curves — download SVG, PNG or CSV." },
  { href: "/tools/papers", icon: "📄", title: "Paper assistant", text: "Search PubMed, read abstracts, summarise papers or PDFs." },
  { href: "/tools/ai-models", icon: "🤖", title: "AI models", text: "ESM-2 mutation scans and BioNexus's own localisation and DNA models — run in your browser." },
  { href: "/tools/assistant", icon: "💬", title: "Ask AI", text: "Molecular biology & bioinformatics questions answered." },
  { href: "/tools/report", icon: "📑", title: "Report", text: "Download your analyses as a PDF or Markdown report." },
];

export default function ToolsHome() {
  return (
    <>
      <h1 className="tools-title">BioNexus tools</h1>
      <p className="small" style={{ marginTop: 0 }}>
        <Label kind="computed" /> results come from Biopython and NCBI. <Label kind="ai" /> text explains them — verify before use.
      </p>
      <div className="tool-tiles">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="tool-tile">
            <span className="tool-icon" aria-hidden="true">{t.icon}</span>
            <span>
              <strong>{t.title}</strong>
              <small>{t.text}</small>
            </span>
          </Link>
        ))}
      </div>
      <p className="small" style={{ marginTop: 24 }}>
        Beta · Fair-use limits apply to AI and database requests. Please don&apos;t upload confidential or patient data.
        Not for clinical diagnosis. <Link href="/feedback?from=app">Send feedback</Link>
      </p>
    </>
  );
}
