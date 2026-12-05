// All marketing copy for features, pipeline, audience and stack lives here
// so it can be edited without touching layout code.

export type Feature = {
  slug: string;
  title: string;
  summary: string;
  detail: string;
  engine: string; // the validated software that produces the numbers
  labels: ("computed" | "ai" | "data")[];
  status: "Live" | "In development" | "Planned";
  href?: string; // the working page on this website
  icon: string;
};

export const features: Feature[] = [
  {
    slug: "research-assistant",
    href: "/tools/assistant",
    title: "AI research assistant",
    summary: "Ask biotechnology and molecular biology questions and get clear, referenced explanations.",
    detail:
      "Answers questions on molecular biology, genetics, biotechnology methods and bioinformatics concepts. Answers are labelled as AI-generated and point you to primary literature on PubMed so you can verify them.",
    engine: "Gemini API with Groq fallback + PubMed links",
    labels: ["ai", "data"],
    status: "Live",
    icon: "chat",
  },
  {
    slug: "dna-analysis",
    href: "/tools/dna",
    title: "DNA analysis",
    summary: "Length, GC content, base composition, reverse complement, translation and ORFs.",
    detail:
      "Paste a sequence or FASTA file. BioNexus validates the input, then computes base composition, GC content, melting temperature for oligos, six-frame translation and open reading frames with Biopython.",
    engine: "Biopython (Bio.Seq, Bio.SeqUtils)",
    labels: ["computed", "ai"],
    status: "Live",
    icon: "dna",
  },
  {
    slug: "protein-analysis",
    href: "/tools/protein",
    title: "Protein analysis",
    summary: "Molecular weight, pI, amino acid composition, GRAVY, instability index and more.",
    detail:
      "Computes physicochemical properties with Biopython's ProtParam module — molecular weight, isoelectric point, extinction coefficients, aromaticity, instability index, GRAVY and hydropathy profiles.",
    engine: "Biopython ProtParam",
    labels: ["computed", "ai"],
    status: "Live",
    icon: "protein",
  },
  {
    slug: "blast",
    href: "/tools/blast",
    title: "BLAST integration",
    summary: "Search for sequence similarity against NCBI databases and read the hits in plain language.",
    detail:
      "Runs blastn, blastp, blastx or tblastn (NCBI BLAST+) against UniProtKB/Swiss-Prot, UniRef90, PDB, AlphaFold DB and ENA nucleotide collections via EMBL-EBI, or NCBI core_nt and nr in NCBI's own queue. Shows hits with E-values, identity, query coverage and alignments; download them as CSV. The AI layer explains what the hits mean without changing the numbers.",
    engine: "NCBI BLAST+ via EMBL-EBI Job Dispatcher / NCBI URL API",
    labels: ["data", "ai"],
    status: "Live",
    icon: "search",
  },
  {
    slug: "gene-expression",
    href: "/tools/expression",
    title: "Gene expression analysis",
    summary: "Upload expression tables, run statistics and explore volcano plots and heatmaps.",
    detail:
      "Upload a gene × sample table or import a study straight from NCBI GEO (NCBI-generated RNA-seq counts or microarray series matrices). Run DESeq2 (PyDESeq2) on raw counts or Welch's t-test on normalised data; get a volcano plot, MA plot, heatmap, sample PCA with k-means (scikit-learn), Reactome and Gene Ontology enrichment with links to KEGG maps, and ready-to-run R and Python scripts.",
    engine: "PyDESeq2 (DESeq2 method), SciPy, scikit-learn, Reactome, g:Profiler",
    labels: ["computed", "ai"],
    status: "Live",
    icon: "chart",
  },
  {
    slug: "paper-assistant",
    href: "/tools/papers",
    title: "Research paper assistant",
    summary: "Search PubMed, summarise papers and get methodologies explained step by step.",
    detail:
      "Find papers on PubMed, or upload a PDF. BioNexus summarises aims, methods and findings and explains techniques — always linked back to the original paper.",
    engine: "NCBI Entrez / PubMed + AI summaries",
    labels: ["data", "ai"],
    status: "Live",
    icon: "paper",
  },
  {
    slug: "visualisation",
    href: "/tools/visualise",
    title: "Bioinformatics visualisation",
    summary: "Charts of GC content, GC skew, composition, hydropathy and charge — download as SVG, PNG or CSV.",
    detail:
      "Paste a DNA or protein sequence to plot GC content and GC skew along the sequence, base and dinucleotide composition, Kyte–Doolittle hydropathy and net charge against pH. Gene expression adds volcano plots, MA plots and heatmaps. Download each chart as SVG or PNG, with its data as CSV. Charts are drawn from computed data, never from AI-generated numbers.",
    engine: "Biopython (Bio.SeqUtils)",
    labels: ["computed"],
    status: "Live",
    icon: "viz",
  },
  {
    slug: "databases",
    href: "/tools/databases",
    title: "Biological databases",
    summary: "UniProt, PDB, AlphaFold DB, InterPro, Ensembl, ClinVar, Reactome, IEDB and PubChem in one place, with a 3D structure viewer.",
    detail:
      "Look up proteins in UniProtKB, open any PDB entry or AlphaFold predicted model in an interactive 3D viewer (coloured by pLDDT confidence), map protein domains with InterPro or scan your own sequence with InterProScan, explore genes, transcripts and orthologues in Ensembl, predict variant effects with Ensembl VEP, search ClinVar, browse Reactome pathways with diagrams, see experimentally tested epitopes from the IEDB, and get PubChem compound properties with Lipinski's rule of five. Records link to each other and to the analysis tools.",
    engine: "UniProt, RCSB PDB, AlphaFold DB, InterPro/InterProScan, Ensembl, NCBI E-utilities, Reactome, IEDB, PubChem, 3Dmol.js",
    labels: ["data"],
    status: "Live",
    icon: "database",
  },
  {
    slug: "variants",
    href: "/tools/variants",
    title: "Variant analysis (VCF)",
    summary: "Summarise a VCF from GATK or bcftools and predict variant effects with Ensembl VEP.",
    detail:
      "Upload a VCF or .vcf.gz to get the statistics GATK VariantEval and bcftools stats report — variant types, transition/transversion ratio, substitutions, indel lengths, per-chromosome counts and per-sample genotypes — then annotate up to 200 variants with the Ensembl Variant Effect Predictor (consequence, impact, HGVS, SIFT, PolyPhen, known ClinVar labels). Download a GATK4 Best Practices script to call variants from raw reads on your own computer or in Galaxy.",
    engine: "BioNexus VCF parser, Ensembl VEP REST, GATK4 (script)",
    labels: ["computed"],
    status: "Live",
    icon: "dna",
  },
  {
    slug: "amr",
    href: "/tools/amr",
    title: "Antimicrobial resistance genes",
    summary: "Screen plasmids, contigs or proteins for resistance, virulence and stress genes.",
    detail:
      "Paste a bacterial sequence or a GenBank accession. BioNexus finds open reading frames and aligns them against the NCBI AMRFinderPlus reference protein database (about 9,900 curated resistance, virulence and stress proteins), reporting the gene, drug class, percent identity and coverage, with exact and close matches highlighted. Continue in Galaxy to run the full AMRFinderPlus program on whole genomes.",
    engine: "NCBI AMRFinderPlus database (public domain), Biopython PairwiseAligner",
    labels: ["computed", "data"],
    status: "Live",
    icon: "search",
  },
  {
    slug: "microbiome",
    href: "/tools/microbiome",
    title: "Microbiome diversity (QIIME 2-style)",
    summary: "Alpha and beta diversity, PCoA, PERMANOVA and taxa bar plots from a 16S/ITS feature table.",
    detail:
      "Upload a feature table exported from QIIME 2 (or a mothur .shared file) with sample metadata. BioNexus rarefies to an even depth and computes the QIIME 2 core metrics — observed features, Shannon, Simpson, Pielou evenness and Chao1 with Kruskal-Wallis tests, Bray-Curtis and Jaccard PCoA with PERMANOVA — plus top-taxa bar plots at any rank. A QIIME 2 workflow script and Galaxy hand-off cover denoising and taxonomy from raw reads.",
    engine: "NumPy, SciPy (QIIME 2 core-metrics equivalents)",
    labels: ["computed"],
    status: "Live",
    icon: "chart",
  },
  {
    slug: "single-cell",
    href: "/tools/singlecell",
    title: "Single-cell RNA-seq (Scanpy / Seurat)",
    summary: "QC, UMAP, Leiden clusters, marker genes and cell-type prediction for 10x single-cell data.",
    detail:
      "Upload a 10x Genomics .h5, a zipped matrix folder, an .h5ad or a count table (up to 4 MB and 10,000 cells), or try the PBMC 3k example. BioNexus runs the standard Seurat/Scanpy workflow: quality control, normalisation, highly variable genes, PCA, shared-nearest-neighbour Leiden clustering, a t-SNE map and Wilcoxon marker genes, with optional cell-type prediction by the BioNexus PBMC model. Download Seurat (R) and Scanpy (Python) scripts to run larger datasets yourself.",
    engine: "NumPy, SciPy, scikit-learn, leidenalg; Seurat and Scanpy script export",
    labels: ["computed", "ai"],
    status: "Live",
    icon: "chart",
  },
  {
    slug: "ai-models",
    href: "/tools/ai-models",
    title: "AI models for biology",
    summary: "ESM-2 protein language model and BioNexus's own trained DNA, protein and expression models.",
    detail:
      "Run Meta AI's ESM-2 (150M) in your own browser — your sequence never leaves your device — for a zero-shot scan of every possible amino-acid substitution and scores for your own variants. Use BioNexus's own models — a protein subcellular-localisation predictor built on ESM-2 embeddings, convolutional DNA classifiers for promoters and coding sequence, and a single-cell PBMC cell-type predictor. Each model card lists its training data and accuracy on held-out test data.",
    engine: "ESM-2 (MIT) and BioNexus models via ONNX Runtime Web; trained with PyTorch and scikit-learn",
    labels: ["ai"],
    status: "Live",
    icon: "chat",
  },
  {
    slug: "phylogenetics",
    href: "/tools/phylogeny",
    title: "Phylogenetics (MEGA-style)",
    summary: "Align sequences with Clustal Omega and build neighbour-joining or UPGMA trees with bootstrap support.",
    detail:
      "Paste FASTA or fetch accessions from NCBI, align with Clustal Omega (EMBL-EBI), choose p-distance, Jukes–Cantor or Poisson distances, and build NJ or UPGMA trees with up to 1,000 bootstrap replicates. Export the tree as Newick and the alignment as a MEGA .meg file.",
    engine: "Clustal Omega (EMBL-EBI), Biopython Bio.Phylo",
    labels: ["computed"],
    status: "Live",
    icon: "tree",
  },
  {
    slug: "docking",
    href: "/tools/docking",
    title: "Molecular docking",
    summary: "AutoDock Vina docking that runs in your own browser — no installation, nothing uploaded.",
    detail:
      "Load a receptor from the PDB, pick a ligand from PubChem (or upload your own), set the binding box around a bound ligand, and dock with AutoDock Vina 1.2 compiled to WebAssembly (Webina). Inspect poses and contact residues in 3D and download the results.",
    engine: "AutoDock Vina 1.2.3 (Webina), Open Babel",
    labels: ["computed"],
    status: "Live",
    icon: "dock",
  },
  {
    slug: "code-export",
    title: "Reproducible R & Python",
    summary: "Every major analysis comes with a ready-to-run R and Python script.",
    detail:
      "DNA, protein, gene expression and phylogenetics results include a script (Biostrings, DESeq2, ape/phangorn in R; Biopython, PyDESeq2, SciPy, scikit-learn in Python) that reproduces the analysis on your own computer — for theses, supervisors and reviewers.",
    engine: "Generated R and Python scripts",
    labels: ["computed"],
    status: "Live",
    icon: "code",
  },
  {
    slug: "reports",
    href: "/tools/report",
    title: "Research report generator",
    summary: "Turn analyses into structured reports with methods, results and tool versions.",
    detail:
      "Export analyses as structured reports (PDF/Markdown) that separate computed results from AI interpretation and record software versions and parameters for reproducibility.",
    engine: "fpdf2 report engine with software versions",
    labels: ["computed", "ai"],
    status: "Live",
    icon: "report",
  },
];

export const pipeline = [
  { title: "Upload", text: "A researcher pastes or uploads a DNA sequence, protein or dataset.", label: "data" },
  { title: "Validate", text: "BioNexus checks the format and alphabet before anything runs.", label: "computed" },
  { title: "Compute", text: "Python and Biopython calculate the properties exactly.", label: "computed" },
  { title: "Query databases", text: "NCBI, GEO, UniProt, PDB, AlphaFold, InterPro, Ensembl, ClinVar, Reactome, PubChem and BLAST are queried when needed.", label: "data" },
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
  { role: "Languages", tool: "Python · R scripts" },
  { role: "AI explanations", tool: "Gemini · Groq" },
  { role: "Biological databases", tool: "NCBI · GEO · ClinVar · PubChem · UniProt · PDB · AlphaFold DB · InterPro · Ensembl · Reactome" },
  { role: "Sequence analysis", tool: "Biopython" },
  { role: "Statistics & ML", tool: "PyDESeq2 · SciPy · scikit-learn" },
  { role: "Docking & structures", tool: "AutoDock Vina (Webina) · 3Dmol.js" },
  { role: "Website", tool: "Next.js" },
  { role: "Database & auth", tool: "Supabase" },
  { role: "Pathways", tool: "Reactome · Gene Ontology" },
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
