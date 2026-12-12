// Named pages for each BLAST program under /tools/blast.
//
// Search Console shows people arrive searching for the program, not the suite:
// blastp (12 impressions), blastx (4), "blastp search" (3), tblastn, "blastn
// search", "ncbi blastx". A single /tools/blast page competes for all of them
// at once and ranks for none, so each program gets a page that says what it
// does, what to paste into it, and when to reach for a different one.
//
// All four run the same EMBL-EBI search as the combined tool; these pages only
// preset the program and supply the surrounding explanation.

import type { Faq } from "../ToolSeoFooter";
import type { PageSeo } from "../../lib/seo";

export type ProgramSlug = "blastp" | "blastn" | "blastx" | "tblastn";

export type ProgramPage = {
  slug: ProgramSlug;
  h1: string;
  /** Query type the program expects, shown under the heading. */
  lede: string;
  seo: PageSeo;
  sections: { heading: string; body: string }[];
  faqs: Faq[];
};

export const programs: ProgramPage[] = [
  {
    slug: "blastp",
    h1: "blastp — protein BLAST search online",
    lede: "Paste a protein sequence to search it against UniProtKB/Swiss-Prot. Free, no account, runs through the EMBL-EBI Job Dispatcher.",
    seo: {
      title: "blastp Online — Free Protein BLAST Search Against Swiss-Prot",
      description:
        "Run blastp online for free. Paste a protein sequence to search UniProtKB/Swiss-Prot and get E-values, percent identity, coverage, alignments and a CSV download, with a plain-language explanation of what the hits mean. No account needed.",
      keywords: ["blastp", "blastp online", "blastp search", "protein blast online", "blastp swiss-prot", "free protein BLAST"],
    },
    sections: [
      {
        heading: "What blastp does",
        body:
          "blastp compares a protein query against a protein database. It is the program to use when you have an amino acid sequence and want to know what it is, what it resembles, or which organisms carry something similar. Matches are scored with a substitution matrix, so blastp finds relationships that are invisible at the DNA level — two genes can encode near-identical proteins while their nucleotide sequences have drifted apart through synonymous changes.",
      },
      {
        heading: "Reading the results",
        body:
          "The E-value is the number of hits of at least this quality you would expect to see by chance in a database of this size, so smaller is stronger. Below 1e-5 is usually treated as meaningful homology and below 1e-50 as near-certain. Read it alongside coverage: a high identity over 20 residues of a 400-residue protein is a shared motif, not a shared function. Bit score, unlike E-value, does not change with database size, which makes it the better figure for comparing searches run at different times.",
      },
      {
        heading: "When to use something else",
        body:
          "If your sequence is DNA, use blastx, which translates the query in all six frames before searching a protein database. If you want to find the genomic or transcript region encoding a known protein, use tblastn. If you need to compare DNA against DNA, use blastn.",
      },
    ],
    faqs: [
      { q: "What is blastp used for?", a: "blastp searches a protein query against a protein database. Use it to identify an unknown amino acid sequence, find homologues in other organisms, or check which characterised proteins your sequence resembles." },
      { q: "Can I run blastp online for free?", a: "Yes. Paste your protein sequence above and BioNexus runs the search through the EMBL-EBI Job Dispatcher. It is free and needs no account." },
      { q: "What is a good E-value for blastp?", a: "Below 1e-5 is generally accepted as meaningful homology, and below 1e-50 as near-certain. Always check coverage too — a strong E-value over a short stretch of a long protein indicates a shared domain rather than a shared function." },
      { q: "What is the difference between blastp and blastx?", a: "blastp takes a protein query; blastx takes a DNA query, translates it in all six reading frames and searches each translation against a protein database. Use blastx when you have nucleotide sequence and want protein-level hits." },
    ],
  },
  {
    slug: "blastn",
    h1: "blastn — nucleotide BLAST search online",
    lede: "Paste a DNA or RNA sequence to search it against nucleotide collections. Free, no account, runs through the EMBL-EBI Job Dispatcher.",
    seo: {
      title: "blastn Online — Free Nucleotide BLAST Search by Sequence",
      description:
        "Run blastn online for free. Paste a DNA or RNA sequence to search nucleotide databases and get E-values, percent identity, coverage, alignments and a CSV download, with a plain-language explanation of the hits. No installation or account.",
      keywords: ["blastn", "blastn online", "blastn search", "nucleotide blast online", "DNA sequence BLAST", "online blast"],
    },
    sections: [
      {
        heading: "What blastn does",
        body:
          "blastn compares a nucleotide query against a nucleotide database. It is the right choice for identifying a sequencing read or plasmid insert, confirming a PCR product, checking primer specificity, or finding the same gene in a closely related species. Because it compares bases directly rather than translations, it is sensitive to recent, closely related sequence and loses power quickly as species diverge.",
      },
      {
        heading: "Reading the results",
        body:
          "Expect near-identical matches to return E-values at or near zero with identity above 98%. Check the alignment length against your query length before concluding anything: a short high-identity match is often a repeat, a vector fragment or a conserved motif rather than the gene you are after. If a search of an unfamiliar sequence returns nothing, that is informative — try blastx, which can detect coding similarity that nucleotide comparison misses.",
      },
      {
        heading: "When to use something else",
        body:
          "For protein-level similarity across species, translate the comparison: blastx searches your DNA query against proteins, and is far more sensitive for anything beyond close relatives. If you already have a protein sequence, use blastp against a protein database or tblastn against nucleotide sequences.",
      },
    ],
    faqs: [
      { q: "What is blastn used for?", a: "blastn searches a DNA or RNA query against nucleotide databases. It is used to identify sequencing reads, confirm PCR products and plasmid inserts, check primer specificity, and find the same gene in a related species." },
      { q: "Why does blastn find nothing when blastx finds hits?", a: "Nucleotide sequence diverges much faster than the protein it encodes, because many base changes are synonymous. blastx translates your query in all six frames and compares at the protein level, so it detects relationships blastn cannot see." },
      { q: "Is this blastn search free?", a: "Yes. It is free, runs in your browser through the EMBL-EBI Job Dispatcher, and needs no account." },
      { q: "What identity counts as a match in blastn?", a: "For the same gene in the same species, expect above 98% identity over most of the query. Lower identity over a short stretch often reflects a repeat or conserved motif rather than the sequence you are looking for, so always read identity together with coverage." },
    ],
  },
  {
    slug: "blastx",
    h1: "blastx — translated DNA to protein BLAST search",
    lede: "Paste a DNA sequence to translate it in all six reading frames and search the translations against UniProtKB/Swiss-Prot. Free, no account.",
    seo: {
      title: "blastx Online — Free Translated Nucleotide to Protein BLAST",
      description:
        "Run blastx online for free. Paste a DNA sequence and BioNexus translates all six reading frames and searches them against UniProtKB/Swiss-Prot, returning E-values, identity, coverage and alignments with a plain-language explanation.",
      keywords: ["blastx", "blastx online", "ncbi blastx", "translated blast", "DNA to protein blast", "six frame translation blast"],
    },
    sections: [
      {
        heading: "What blastx does",
        body:
          "blastx takes a nucleotide query, translates it in all six reading frames, and searches each translation against a protein database. It is the most useful program for an unknown coding sequence, because it works without knowing the reading frame and often identifies the protein even when the DNA itself matches nothing. It is the standard first step for annotating a new transcript, contig or EST.",
      },
      {
        heading: "Reading the results",
        body:
          "Each hit reports the frame it was found in, which tells you the orientation and offset of the coding sequence. A negative frame means the gene sits on the reverse strand. Where a hit stops abruptly mid-alignment, suspect a frameshift from a sequencing error or an intron that has not been spliced out of your query. Because the search space is six times larger than a simple protein search, E-values are correspondingly adjusted.",
      },
      {
        heading: "When to use something else",
        body:
          "If you already have the protein sequence, blastp is faster and more direct. If you want to locate a known protein in genomic or transcript sequence, use tblastn, which translates the database rather than the query. For identifying a near-identical nucleotide sequence, blastn is quicker.",
      },
    ],
    faqs: [
      { q: "What is blastx used for?", a: "blastx translates a DNA query in all six reading frames and searches those translations against a protein database. It is the usual first step for identifying an unknown coding sequence, transcript or contig, because it works without knowing the reading frame." },
      { q: "What does the frame number in a blastx hit mean?", a: "It is the reading frame the match was found in. Frames 1 to 3 are the forward strand at three offsets; negative frames are the reverse strand. The frame tells you the orientation and offset of the coding sequence in your query." },
      { q: "Why does my blastx alignment stop in the middle?", a: "A truncated alignment usually means a frameshift — commonly an indel from a sequencing error — or an unspliced intron interrupting the coding sequence. Check the raw read quality at that position." },
      { q: "Is blastx better than blastn for unknown sequences?", a: "Usually, yes. Protein sequence is conserved far longer than the DNA encoding it, so blastx detects distant relationships that blastn misses entirely." },
    ],
  },
  {
    slug: "tblastn",
    h1: "tblastn — protein against translated nucleotide BLAST",
    lede: "Paste a protein sequence to search it against nucleotide sequences translated in all six frames. Free, no account.",
    seo: {
      title: "tblastn Online — Free Protein to Translated Nucleotide BLAST",
      description:
        "Run tblastn online for free. Paste a protein sequence and BioNexus searches it against nucleotide databases translated in all six reading frames — for finding unannotated genes, pseudogenes and coding regions missing from protein databases.",
      keywords: ["tblastn", "tblastn online", "protein to nucleotide blast", "find gene from protein sequence", "unannotated gene search", "translated database blast"],
    },
    sections: [
      {
        heading: "What tblastn does",
        body:
          "tblastn is the mirror image of blastx: it takes a protein query and searches it against nucleotide sequences translated in all six reading frames. This matters because protein databases only contain what someone has already annotated. tblastn searches the underlying nucleotide sequence directly, so it finds coding regions that no one has catalogued yet — genes missing from an annotation, pseudogenes, and homologues in genomes that have been sequenced but not curated.",
      },
      {
        heading: "Reading the results",
        body:
          "Hits are reported against nucleotide records with the frame and the translated alignment, so you can see both where in the sequence the match falls and what it encodes. In genomic sequence from eukaryotes, expect a single protein to match as several separate alignments — one per exon — because introns interrupt the coding sequence and break the alignment.",
      },
      {
        heading: "When to use something else",
        body:
          "If you only need to know what a protein is, blastp against a curated protein database is faster and cleaner. Use tblastn specifically when you suspect the protein you are looking for is absent from protein databases, or when you need the nucleotide coordinates of the coding region.",
      },
    ],
    faqs: [
      { q: "What is tblastn used for?", a: "tblastn searches a protein query against nucleotide databases translated in all six frames. Use it to locate genes that are not yet annotated, find pseudogenes, or identify the coding region for a protein in genomic or transcript sequence." },
      { q: "What is the difference between tblastn and blastx?", a: "They are mirror images. blastx translates your DNA query and searches it against proteins; tblastn takes a protein query and searches it against a translated nucleotide database. Which one you need depends on which sequence type you already have." },
      { q: "Why does one protein match several times in the same hit?", a: "In eukaryotic genomic sequence, introns interrupt the coding sequence, so a single protein typically aligns as one block per exon rather than as a single continuous match." },
      { q: "Is this tblastn search free?", a: "Yes. It is free, runs through the EMBL-EBI Job Dispatcher, and needs no account." },
    ],
  },
];

export const programBySlug = Object.fromEntries(programs.map((p) => [p.slug, p])) as Record<ProgramSlug, ProgramPage>;
