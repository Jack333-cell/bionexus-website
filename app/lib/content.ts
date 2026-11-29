// All marketing copy for features, pipeline, audience and stack lives here
// so it can be edited without touching layout code.

export type Feature = {
  slug: string;
  title: string;
  summary: string;
  detail: string;
  engine: string; // the validated software that produces the numbers
  labels: ("computed" | "ai" | "data")[];
  status: "Live in app" | "In development" | "Planned";
  icon: string;
};

export const features: Feature[] = [
  {
    slug: "research-assistant",
    title: "AI research assistant",
    summary: "Ask biotechnology and molecular biology questions and get clear, referenced explanations.",
    detail:
      "Answers questions on molecular biology, genetics, biotechnology methods and bioinformatics concepts. Answers are labelled as AI-generated and point you to primary literature on PubMed so you can verify them.",
    engine: "Gemini API with Groq fallback + PubMed links",
    labels: ["ai", "data"],
    status: "Live in app",
    icon: "chat",
  },
  {
    slug: "dna-analysis",
    title: "DNA analysis",
    summary: "Length, GC content, base composition, reverse complement, translation and ORFs.",
    detail:
      "Paste a sequence or FASTA file. BioNexus validates the input, then computes base composition, GC content, melting temperature for oligos, six-frame translation and open reading frames with Biopython.",
    engine: "Biopython (Bio.Seq, Bio.SeqUtils)",
    labels: ["computed", "ai"],
    status: "Live in app",
    icon: "dna",
  },
  {
    slug: "protein-analysis",
    title: "Protein analysis",
    summary: "Molecular weight, pI, amino acid composition, GRAVY, instability index and more.",
    detail:
      "Computes physicochemical properties with Biopython's ProtParam module — molecular weight, isoelectric point, extinction coefficients, aromaticity, instability index, GRAVY and hydropathy profiles.",
    engine: "Biopython ProtParam",
    labels: ["computed", "ai"],
    status: "Live in app",
    icon: "protein",
  },
  {
    slug: "blast",
    title: "BLAST integration",
    summary: "Search for sequence similarity against NCBI databases and read the hits in plain language.",
    detail:
      "Submits nucleotide or protein queries to NCBI BLAST, then presents hits with E-values, identity and coverage. The AI layer explains what the hits mean without changing the numbers.",
    engine: "NCBI BLAST (via Biopython NCBIWWW)",
    labels: ["data", "ai"],
    status: "In development",
    icon: "search",
  },
  {
    slug: "gene-expression",
    title: "Gene expression analysis",
    summary: "Upload expression tables, run statistics and explore volcano plots and heatmaps.",
    detail:
      "Upload a gene × sample table, define groups and get fold changes, statistical tests and FDR-corrected p-values, with volcano plots and heatmaps. Count-based RNA-seq will be routed to dedicated methods (DESeq2/edgeR-style).",
    engine: "SciPy, statsmodels, Plotly",
    labels: ["computed", "ai"],
    status: "Planned",
    icon: "chart",
  },
  {
    slug: "paper-assistant",
    title: "Research paper assistant",
    summary: "Search PubMed, summarise papers and get methodologies explained step by step.",
    detail:
      "Find papers on PubMed, or upload a PDF. BioNexus summarises aims, methods and findings and explains techniques — always linked back to the original paper.",
    engine: "NCBI Entrez / PubMed + AI summaries",
    labels: ["data", "ai"],
    status: "Live in app",
    icon: "paper",
  },
  {
    slug: "visualisation",
    title: "Bioinformatics visualisation",
    summary: "Interactive charts: GC skew, composition, hydropathy, volcano plots and more.",
    detail:
      "Every analysis comes with interactive, publication-ready charts you can download. Charts are drawn from the computed data, never from AI-generated numbers.",
    engine: "Plotly",
    labels: ["computed"],
    status: "Live in app",
    icon: "viz",
  },
  {
    slug: "reports",
    title: "Research report generator",
    summary: "Turn analyses into structured reports with methods, results and tool versions.",
    detail:
      "Export analyses as structured reports (PDF/Markdown) that separate computed results from AI interpretation and record software versions and parameters for reproducibility.",
    engine: "Report engine with full provenance",
    labels: ["computed", "ai"],
    status: "Live in app",
    icon: "report",
  },
];

export const pipeline = [
  { title: "Upload", text: "A researcher pastes or uploads a DNA sequence, protein or dataset.", label: "data" },
  { title: "Validate", text: "BioNexus checks the format and alphabet before anything runs.", label: "computed" },
  { title: "Compute", text: "Python and Biopython calculate the properties exactly.", label: "computed" },
  { title: "Query databases", text: "NCBI, PubMed and BLAST are queried when needed.", label: "data" },
  { title: "Explain", text: "An AI model explains the results it is given — in plain language.", label: "ai" },
  { title: "Report", text: "Download a report that keeps results and explanations separate.", label: "computed" },
] as const;

export const audience = [
  { title: "Undergraduate students", text: "Understand sequences, lab results and concepts faster." },
  { title: "MSc & PhD researchers", text: "Analyse data and read literature for your thesis." },
  { title: "Lecturers", text: "Create teaching examples and explain methods to classes." },
  { title: "Research laboratories", text: "Shared, reproducible analyses for the whole lab." },
  { title: "Biotech companies", text: "Fast first-pass analysis and literature triage." },
];

export const stack = [
  { role: "Language", tool: "Python" },
  { role: "AI explanations", tool: "Gemini · Groq" },
  { role: "Biological databases", tool: "NCBI · PubMed · BLAST" },
  { role: "Sequence analysis", tool: "Biopython" },
  { role: "Analysis app", tool: "Streamlit" },
  { role: "Website", tool: "Next.js" },
  { role: "Database & auth", tool: "Supabase" },
  { role: "Visualisation", tool: "Plotly" },
];

export const faqs = [
  {
    q: "Is BioNexus just a chatbot?",
    a: "No. Sequence analysis, statistics and biological calculations are done by established scientific software such as Biopython and NCBI tools. The AI model only explains results that the software has already produced, and every output is labelled so you can see which is which.",
  },
  {
    q: "Can I trust the AI explanations?",
    a: "Treat them like a knowledgeable colleague's first take: helpful, but not peer-reviewed. AI explanations are always marked as AI-generated and linked to sources where possible. Numbers and statistics come only from the computed layer.",
  },
  {
    q: "Is it free?",
    a: "Yes, during the early-access phase BioNexus runs on free-tier services and is free for students and researchers. Paid plans for heavier use and laboratories will come later.",
  },
  {
    q: "What happens to my sequences and data?",
    a: "Your data is used only to run your analysis. Because the beta uses free-tier AI services, avoid uploading confidential, patient-identifiable or unpublished proprietary data until the paid, privacy-hardened tier is available.",
  },
  {
    q: "Can I use BioNexus results in my thesis or paper?",
    a: "Computed results come with the software and version used, so you can cite the underlying tools (e.g. Biopython, NCBI BLAST). AI-generated text should not be pasted into publications without your own verification and rewriting.",
  },
];
