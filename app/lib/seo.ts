// Search metadata per route. Titles lead with what people actually type into Google,
// and every description says plainly that the tool is free and runs in the browser.
import type { Metadata } from "next";
import { site } from "./site";

export type PageSeo = { title: string; description: string; keywords: string[] };

export const toolSeo: Record<string, PageSeo> = {
  "/tools/dna": {
    title: "DNA Sequence Analysis Online — GC Content, ORF Finder, Reverse Complement",
    description:
      "Free online DNA sequence analysis. Paste a FASTA or raw sequence to get GC content, base composition, melting temperature, reverse complement, six-frame translation and open reading frames, computed with Biopython. No installation, no sign-up.",
    keywords: ["DNA sequence analysis online", "GC content calculator", "reverse complement tool", "ORF finder online", "six frame translation", "melting temperature calculator", "free Biopython tool"],
  },
  "/tools/protein": {
    title: "Protein Analysis Online — Molecular Weight, pI and ProtParam Calculator",
    description:
      "Free protein sequence analysis in your browser: molecular weight, isoelectric point (pI), amino acid composition, extinction coefficient, instability index, aromaticity and GRAVY hydropathy, computed with Biopython ProtParam.",
    keywords: ["protein molecular weight calculator", "isoelectric point calculator", "ProtParam online", "GRAVY hydropathy", "instability index", "protein sequence analysis online"],
  },
  "/tools/blast": {
    title: "Online BLAST Search — Free blastn, blastp, blastx Sequence Similarity",
    description:
      "Run BLAST online for free. Search blastn, blastp, blastx and tblastn against UniProtKB/Swiss-Prot, PDB, AlphaFold DB and ENA through EMBL-EBI, with E-values, identity, coverage, alignments, CSV download and a plain-language explanation of the hits.",
    keywords: ["online BLAST search", "free BLAST tool", "blastn online", "blastp online", "sequence similarity search", "BLAST results explained"],
  },
  "/tools/expression": {
    title: "RNA-seq Differential Expression Online — DESeq2 and NCBI GEO Analysis",
    description:
      "Free differential gene expression analysis in the browser. Load an NCBI GEO dataset or upload a count matrix, run DESeq2 or a Welch t-test, and get volcano plots, PCA, heatmaps and pathway enrichment with Reactome and GO.",
    keywords: ["DESeq2 online", "RNA-seq analysis online free", "differential gene expression tool", "NCBI GEO analysis", "volcano plot online", "pathway enrichment Reactome"],
  },
  "/tools/databases": {
    title: "UniProt, PDB, AlphaFold, Ensembl and ClinVar Lookup in One Place",
    description:
      "Search UniProt, the Protein Data Bank, AlphaFold DB, InterPro, Ensembl, ClinVar, Reactome, IEDB and PubChem from a single page, with a 3D structure viewer, domain maps, pathway diagrams and variant records — free, no account needed.",
    keywords: ["UniProt search", "PDB structure viewer online", "AlphaFold database lookup", "InterPro domains", "Ensembl gene lookup", "ClinVar variant search", "PubChem compound properties"],
  },
  "/tools/variants": {
    title: "VCF Analysis Online — Variant Statistics and Ensembl VEP Annotation",
    description:
      "Upload a VCF from GATK, bcftools or DeepVariant to get Ti/Tv ratio, variant types, indel lengths and per-sample genotypes, then annotate variants with the Ensembl Variant Effect Predictor. Includes a ready-made GATK Best Practices script.",
    keywords: ["VCF analysis online", "Ensembl VEP online", "variant annotation tool", "Ti/Tv ratio calculator", "GATK pipeline script", "VCF statistics free"],
  },
  "/tools/amr": {
    title: "Antimicrobial Resistance Gene Finder — Free AMR Screening Online",
    description:
      "Screen a bacterial genome, plasmid, contig or protein for antimicrobial resistance, virulence and stress genes against the NCBI AMRFinderPlus reference database. Reports the gene, drug class, percent identity and coverage. Free and online.",
    keywords: ["antimicrobial resistance gene finder", "AMR screening online", "AMRFinderPlus online", "resistance gene detection free", "plasmid resistance genes", "bacterial genome AMR"],
  },
  "/tools/microbiome": {
    title: "16S Microbiome Diversity Analysis Online — Alpha, Beta, PCoA, PERMANOVA",
    description:
      "Free QIIME 2-style microbiome analysis. Upload a feature table and metadata to get rarefaction, Shannon, Simpson, Chao1 and Pielou diversity with Kruskal-Wallis tests, Bray-Curtis and Jaccard PCoA with PERMANOVA, and taxa bar plots.",
    keywords: ["16S microbiome analysis online", "alpha diversity calculator", "beta diversity PCoA", "PERMANOVA online", "QIIME 2 alternative", "Shannon diversity index tool"],
  },
  "/tools/singlecell": {
    title: "Single-cell RNA-seq Analysis Online — Clustering, t-SNE and Marker Genes",
    description:
      "Free single-cell RNA-seq analysis in the browser. Upload a 10x Genomics matrix or .h5ad and get quality control, normalisation, PCA, Leiden clustering, a t-SNE map, Wilcoxon marker genes and cell-type prediction. Exports Seurat and Scanpy scripts.",
    keywords: ["single cell RNA-seq analysis online", "Scanpy online", "Seurat alternative online", "Leiden clustering tool", "10x Genomics analysis free", "cell type prediction"],
  },
  "/tools/ai-models": {
    title: "ESM-2 Protein Language Model Online — Free Variant Effect Prediction",
    description:
      "Run ESM-2 in your own browser for a zero-shot mutational scan of any protein and scores for your variants — your sequence never leaves your device. Also includes BioNexus models for protein subcellular localisation and DNA promoter detection.",
    keywords: ["ESM-2 online", "protein language model variant effect", "zero-shot mutation prediction", "protein localisation predictor", "promoter prediction deep learning", "free AI protein tool"],
  },
  "/tools/phylogeny": {
    title: "Phylogenetic Tree Builder Online — Free Alignment, NJ and UPGMA Trees",
    description:
      "Build a phylogenetic tree online for free. Fetch sequences by accession, align them with Clustal Omega at EMBL-EBI, then compute distances and neighbour-joining or UPGMA trees with bootstrap support. Export in Newick and MEGA format.",
    keywords: ["phylogenetic tree builder online", "neighbour joining tree", "UPGMA tree online", "Clustal Omega alignment", "MEGA alternative online", "bootstrap phylogeny free"],
  },
  "/tools/docking": {
    title: "Molecular Docking Online — Free AutoDock Vina in Your Browser",
    description:
      "Run molecular docking free in the browser with AutoDock Vina compiled to WebAssembly. Load a PDB receptor and a ligand, set the search box, and get binding affinities in kcal/mol with poses shown in an interactive 3D viewer.",
    keywords: ["molecular docking online free", "AutoDock Vina online", "protein ligand docking browser", "binding affinity prediction", "docking without installation", "Webina"],
  },
  "/tools/papers": {
    title: "Research Paper Assistant — Search PubMed and Summarise Papers Free",
    description:
      "Search PubMed, read abstracts and get clear summaries of research papers, or upload a PDF and ask questions about it. Built for biotechnology and life science students and researchers. Free to use.",
    keywords: ["PubMed search tool", "research paper summariser", "AI paper assistant", "scientific literature search free", "PDF paper questions", "biotechnology literature"],
  },
  "/tools/visualise": {
    title: "Bioinformatics Charts and Visualisation — Free Plots for Biological Data",
    description:
      "Turn biological data into publication-ready charts: bar, line and scatter plots, heatmaps and sequence composition. Download every chart as SVG, PNG or CSV. Free and browser-based.",
    keywords: ["bioinformatics visualisation online", "biological data charts", "heatmap generator free", "publication ready plots", "sequence composition chart"],
  },
  "/tools/report": {
    title: "Research Report Generator — Collect Results into a Shareable Report",
    description:
      "Gather results from every BioNexus tool into one report with your methods, figures and sources, then download it as a PDF. Computed results and AI explanations stay clearly separated.",
    keywords: ["research report generator", "bioinformatics report PDF", "lab report tool", "methods and results report", "scientific report builder"],
  },
  "/tools/assistant": {
    title: "AI Biology Assistant — Ask Molecular Biology and Bioinformatics Questions",
    description:
      "Ask questions on molecular biology, genetics, biotechnology methods and bioinformatics concepts and get clear explanations with links to primary literature on PubMed. Answers are labelled as AI-generated so you can verify them.",
    keywords: ["AI biology assistant", "molecular biology questions", "bioinformatics help", "biotechnology study help", "ask AI about genetics"],
  },
};

/** Build Next.js metadata for a route, including the canonical URL. */
export function pageMetadata(path: string, seo?: PageSeo): Metadata {
  const s = seo ?? toolSeo[path];
  if (!s) return { alternates: { canonical: path } };
  return {
    title: { absolute: `${s.title} | ${site.name}` },
    description: s.description,
    keywords: s.keywords,
    alternates: { canonical: path },
    openGraph: { title: s.title, description: s.description, url: `${site.url}${path}`, siteName: site.name, type: "website", images: ["/opengraph-image"] },
    twitter: { card: "summary_large_image", title: s.title, description: s.description, images: ["/opengraph-image"] },
  };
}
