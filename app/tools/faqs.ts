// Questions people actually search for, per tool. Rendered on the page and as FAQPage
// structured data, which is what Google uses for the "People also ask" style results.
import type { Faq } from "./ToolSeoFooter";

export const toolFaqs: Record<string, Faq[]> = {
  "/tools/dna": [
    { q: "How do I calculate GC content online?", a: "Paste your DNA sequence or FASTA file into the box above and BioNexus returns GC content as a percentage, along with the count of each base. The calculation uses Biopython, the standard Python library for sequence analysis." },
    { q: "What is a good GC content for PCR primers?", a: "Most primers work well between 40% and 60% GC. Below 40% the primer may bind weakly; above 60% it can form secondary structures. This tool reports GC content and melting temperature so you can check both." },
    { q: "How do I find open reading frames in a sequence?", a: "Paste the sequence and BioNexus translates all six frames and lists every open reading frame with its start, stop, length and protein translation. You can set the minimum length to filter out short, likely spurious frames." },
    { q: "Is this DNA analysis tool free?", a: "Yes. Every BioNexus tool is free, needs no account, and runs in your browser." },
  ],
  "/tools/protein": [
    { q: "How do I calculate the molecular weight of a protein?", a: "Paste the amino acid sequence above. BioNexus computes molecular weight from the standard residue masses using Biopython's ProtParam, the same method behind ExPASy ProtParam." },
    { q: "What does the isoelectric point (pI) tell me?", a: "The pI is the pH at which the protein carries no net charge. It is useful for choosing a buffer pH for ion-exchange chromatography and for predicting how the protein will run on an isoelectric focusing gel." },
    { q: "What is the instability index?", a: "It estimates whether a protein will be stable in a test tube. A value below 40 suggests a stable protein; above 40 suggests it may degrade quickly. The index comes from the dipeptide composition (Guruprasad et al., 1990)." },
    { q: "What does the GRAVY score mean?", a: "GRAVY is the average hydropathy of all residues. A positive value suggests a hydrophobic, often membrane-associated protein; a negative value suggests a soluble, hydrophilic one." },
  ],
  "/tools/blast": [
    { q: "Can I run BLAST online for free?", a: "Yes. BioNexus submits your sequence to the EMBL-EBI Job Dispatcher, which runs the official NCBI BLAST+ programs, and shows the hits here. There is no charge and no account needed." },
    { q: "Which BLAST program should I use?", a: "Use blastn to compare DNA with DNA, blastp for protein against protein, blastx when you have DNA and want to search protein databases, and tblastn when you have a protein and want to search translated DNA." },
    { q: "What E-value counts as a significant hit?", a: "An E-value is the number of hits that good you would expect by chance. Below 1e-5 is usually treated as meaningful, and below 1e-50 as a strong match, though for short sequences you should also check percent identity and query coverage." },
    { q: "How long does a BLAST search take?", a: "Usually under a minute through EMBL-EBI. Large databases such as NCBI nr can take several minutes when their queue is busy; the page keeps checking and shows the results when they arrive." },
  ],
  "/tools/expression": [
    { q: "Can I run DESeq2 without installing R?", a: "Yes. BioNexus runs PyDESeq2, a faithful Python implementation of DESeq2, on its server. Upload a count matrix or load a dataset from NCBI GEO, and you get log2 fold changes and adjusted p-values without installing anything." },
    { q: "How do I analyse a GEO dataset?", a: "Search for the GEO series accession (for example GSE164073) in the dataset picker, choose the two groups you want to compare, and run the analysis. BioNexus downloads the counts from NCBI and runs the statistics for you." },
    { q: "What adjusted p-value should I use as a cut-off?", a: "An adjusted p-value (Benjamini-Hochberg FDR) below 0.05 is the usual threshold, often combined with an absolute log2 fold change above 1. Both are shown in the results table so you can set your own cut-off." },
    { q: "What is the difference between DESeq2 and a t-test here?", a: "DESeq2 models count data with a negative binomial distribution and shares information across genes, which is more reliable for RNA-seq with few replicates. The Welch t-test is faster and suits data that is already normalised, such as microarrays." },
  ],
  "/tools/databases": [
    { q: "How do I view a protein structure online?", a: "Enter a PDB ID (for example 1TUP) or a UniProt accession in the Protein Data Bank or AlphaFold tab. The structure opens in an interactive 3D viewer you can rotate, zoom and colour, with no plugin or download." },
    { q: "Where can I find an AlphaFold predicted structure?", a: "Use the AlphaFold tab with a UniProt accession or gene name. BioNexus shows the predicted model coloured by pLDDT confidence, a per-residue confidence chart and the predicted aligned error map." },
    { q: "How do I check if a variant is pathogenic?", a: "Search the gene or rsID in the ClinVar tab to see how clinical laboratories have classified that variant. Treat it as research information: a clinical interpretation needs a qualified professional." },
  ],
  "/tools/variants": [
    { q: "How do I annotate a VCF file online?", a: "Upload your VCF (or paste the records) above. BioNexus computes the summary statistics and sends the variants to the Ensembl Variant Effect Predictor, which returns the consequence, impact, HGVS notation, SIFT and PolyPhen scores and any known ClinVar classification." },
    { q: "What is a normal Ti/Tv ratio?", a: "Around 2.0 to 2.1 for whole genomes and 2.8 to 3.3 for exomes. A much lower ratio often means the variant set contains many false positives." },
    { q: "Can I call variants from FASTQ files here?", a: "Not in the browser — variant calling needs your raw reads, a reference genome and hours of compute. The page gives you a ready-made GATK4 Best Practices script to run on your own machine or cluster, and you can bring the resulting VCF back here." },
  ],
  "/tools/amr": [
    { q: "How do I find antimicrobial resistance genes in a genome?", a: "Paste a contig, plasmid, gene or protein sequence, or a GenBank accession. BioNexus finds the open reading frames and aligns them against the NCBI AMRFinderPlus reference database, reporting each resistance, virulence or stress gene with its drug class, identity and coverage." },
    { q: "Does finding a resistance gene mean the bacterium is resistant?", a: "Not necessarily. A gene can be present but not expressed, and resistance can also come from mutations this screen does not check. Genotype predicts resistance; susceptibility testing confirms it." },
    { q: "Which resistance database does this use?", a: "The NCBI Reference Gene Catalog that underlies AMRFinderPlus — a curated, public-domain set of resistance, virulence and stress proteins maintained by the US National Center for Biotechnology Information." },
  ],
  "/tools/microbiome": [
    { q: "How do I calculate alpha diversity from a feature table?", a: "Upload a QIIME 2 or BIOM feature table (or a mothur .shared file) with your sample metadata. BioNexus rarefies to an even depth and computes observed features, Shannon, Simpson, Pielou evenness and Chao1, then tests for differences between groups with Kruskal-Wallis." },
    { q: "What is PERMANOVA used for?", a: "It tests whether communities differ between groups overall, using the whole distance matrix rather than a single diversity number. BioNexus runs it on Bray-Curtis and Jaccard distances with 999 permutations and reports the pseudo-F and p-value." },
    { q: "Do I need QIIME 2 installed?", a: "No, not for this analysis. You do need QIIME 2 (or Galaxy) to turn raw sequencing reads into a feature table; the page gives you a workflow script for that step." },
  ],
  "/tools/singlecell": [
    { q: "Can I analyse single-cell RNA-seq data without coding?", a: "Yes. Upload a 10x Genomics matrix, an .h5ad file or a count table and BioNexus runs the standard workflow — quality control, normalisation, variable genes, PCA, Leiden clustering, a t-SNE map and Wilcoxon marker genes — with no code." },
    { q: "What is the difference between Seurat and Scanpy?", a: "They are the same analysis in two languages: Seurat in R and Scanpy in Python. The steps and results are nearly identical. BioNexus runs the shared workflow and gives you a script for either one to reproduce the run." },
    { q: "How many cells can I analyse here?", a: "Up to about 10,000 cells, with uploads up to roughly 4 MB. For larger datasets, download the Seurat or Scanpy script from the results and run it on your own computer." },
    { q: "How are clusters turned into cell types?", a: "Two ways, and you should use both. The marker genes for each cluster tell you what the cluster is, and the BioNexus PBMC model predicts a type directly for human blood cells. Check that the two agree." },
  ],
  "/tools/ai-models": [
    { q: "Can I run ESM-2 without a GPU?", a: "Yes. BioNexus runs ESM-2 in your own browser using ONNX Runtime Web, on your computer's processor. The model downloads once and is then cached, and your sequence never leaves your device." },
    { q: "How does a protein language model predict whether a mutation is damaging?", a: "ESM-2 learned which amino acid patterns occur in natural proteins. For each position it reports how much less likely the mutant residue is than the original one. A strongly negative score means the change looks unnatural, which often means it is damaging." },
    { q: "Is this a clinical variant classification?", a: "No. These are research predictions. Clinical classification requires evidence from databases such as ClinVar, functional studies and a qualified professional applying ACMG criteria." },
    { q: "How accurate are the BioNexus models?", a: "Each one shows its accuracy on data it never saw during training, in the Model cards tab — including how it was tested, which matters more than the number itself." },
  ],
  "/tools/phylogeny": [
    { q: "How do I build a phylogenetic tree online?", a: "Enter sequence accessions or paste FASTA sequences, align them with Clustal Omega at EMBL-EBI, then build a neighbour-joining or UPGMA tree with bootstrap support. You can download the tree in Newick format or open it in MEGA." },
    { q: "What does the bootstrap value on a branch mean?", a: "It is the percentage of resampled datasets that produced the same branch. Values above 70 are usually treated as reasonable support, and above 95 as strong support." },
    { q: "Should I use neighbour-joining or UPGMA?", a: "Neighbour-joining is the safer default, because it does not assume every lineage evolves at the same rate. UPGMA assumes a constant molecular clock, which is rarely true across distant species." },
  ],
  "/tools/docking": [
    { q: "Can I do molecular docking in a web browser?", a: "Yes. BioNexus runs AutoDock Vina compiled to WebAssembly, so the docking happens on your own computer inside the browser. Load a receptor from the PDB and a ligand, set the search box and run it — nothing is uploaded or installed." },
    { q: "What is Webina?", a: "Webina is a WebAssembly build of AutoDock Vina, created by the Durrant lab, that lets Vina run inside a browser instead of from a command line. BioNexus uses Webina to run Vina 1.2.3 on your machine, with Open Babel preparing the receptor and ligand files." },
    { q: "Does browser docking give the same results as AutoDock Vina on the desktop?", a: "It runs the same Vina code, so with the same receptor, ligand, box and seed you should get the same poses. BioNexus fixes the random seed and shows every parameter it used, and you can download a Vina config file to reproduce the run on the command line." },
    { q: "Do I need to convert my files to PDBQT first?", a: "No. Open Babel runs in the browser and converts your receptor and ligand, adding hydrogens and generating 3D coordinates from SMILES where needed. You can load a PDB straight from the Protein Data Bank or a compound from PubChem." },
    { q: "What does the Vina binding affinity score mean?", a: "It is an estimate of binding free energy in kcal/mol, so more negative is stronger. Values around −7 to −10 kcal/mol are typical for a good small-molecule binder, but the score is an estimate for ranking poses, not a measured affinity." },
    { q: "How do I choose the docking box?", a: "Centre it on the known binding site — often where a ligand already sits in the crystal structure — and make it large enough to hold the ligand with room to rotate, typically 20 to 25 Å per side. Too large a box wastes search effort and lowers pose quality." },
    { q: "What exhaustiveness should I use?", a: "Exhaustiveness controls how hard Vina searches. The default of 8 is adequate for a rigid ligand in a well-defined pocket; raise it to 16 or 32 for flexible ligands or a large box, and accept that run time rises roughly in proportion." },
    { q: "Is my protein structure uploaded to a server?", a: "No. The docking runs entirely in your browser through WebAssembly, so your receptor and ligand never leave your computer. That is the main practical difference from docking web servers that queue your job on their hardware." },
    { q: "Is this AutoDock Vina online tool free?", a: "Yes. It is free, needs no account and nothing to install. AutoDock Vina and Open Babel are open-source, and the docking uses your own computer's processor." },
  ],
  "/tools/papers": [
    { q: "How do I search PubMed from here?", a: "Type your topic, gene or author in the search box. BioNexus queries PubMed directly through the NCBI E-utilities and shows titles, authors, journals and abstracts, with a link to the full record." },
    { q: "Can I ask questions about my own PDF?", a: "Yes. Upload a research paper as a PDF and ask questions about it. The answers are drawn from the text of that paper and are labelled as AI-generated." },
  ],
  "/tools/visualise": [
    { q: "Can I download charts for a publication?", a: "Yes. Every chart on BioNexus can be downloaded as SVG (vector, for journals), PNG, or the underlying data as CSV so you can redraw it yourself." },
  ],
  "/tools/report": [
    { q: "How do I put my results into a report?", a: "Each tool has an \"Add to report\" button. Results you add collect here, where you can arrange them, add your own notes and download the whole thing as a PDF with methods and sources." },
  ],
  "/tools/assistant": [
    { q: "Is the AI assistant reliable for coursework?", a: "Treat it as a study aid, not a source. Answers are labelled as AI-generated and point to primary literature on PubMed — check the papers before citing anything in your own work." },
  ],
};
