// Named single-property calculator pages under /tools/protein.
//
// Search Console shows people arrive by searching for the individual ProtParam
// properties by name ("protparam", "protein pi calculator", "mw calculator
// protein"), not for "protein analysis". One general page cannot rank for all
// of them, so each property gets a page that answers that one question.
//
// The numbers still come from the same Biopython ProtParam endpoint as the main
// tool, so a value never differs depending on which page you opened.

import type { Faq } from "../ToolSeoFooter";
import type { PageSeo } from "../../lib/seo";

/** Which fields of the /api/py/protein response a calculator page shows. */
export type MetricKey = "molecular_weight" | "isoelectric_point" | "extinction";

export type Calculator = {
  slug: string;
  metric: MetricKey;
  h1: string;
  /** One sentence under the heading, before the input box. */
  lede: string;
  seo: PageSeo;
  /** Server-rendered explanation. Each entry becomes a <h2> and a paragraph. */
  sections: { heading: string; body: string }[];
  faqs: Faq[];
};

export const calculators: Calculator[] = [
  {
    slug: "molecular-weight",
    metric: "molecular_weight",
    h1: "Protein molecular weight calculator",
    lede: "Paste an amino acid sequence or FASTA to get its molecular weight in daltons, computed with Biopython ProtParam.",
    seo: {
      title: "Protein Molecular Weight Calculator — Free Online MW from Sequence",
      description:
        "Calculate the molecular weight of a protein from its amino acid sequence, free and online. Enter a sequence or FASTA and get the mass in daltons and kilodaltons, computed with Biopython ProtParam — the same method as ExPASy ProtParam. No sign-up.",
      keywords: [
        "protein molecular weight calculator",
        "molecular weight calculator protein",
        "mw calculator protein",
        "protein size calculator",
        "protein molecular weight prediction",
        "calculate protein mass from sequence",
      ],
    },
    sections: [
      {
        heading: "How the molecular weight is calculated",
        body:
          "The mass is the sum of the average isotopic masses of each amino acid residue in the chain, plus one molecule of water (18.02 Da) for the free N- and C-termini. This is the same average-mass convention used by ExPASy ProtParam, so results are directly comparable. The calculation assumes an unmodified chain: disulphide bonds, glycosylation, phosphorylation and other post-translational modifications are not included, and each will shift the observed mass on a gel or mass spectrum.",
      },
      {
        heading: "Reading the result",
        body:
          "Molecular weight is reported in daltons (Da) and kilodaltons (kDa). A rough sanity check is that an average residue weighs about 110 Da, so a 300-residue protein lands near 33 kDa. A large gap between the calculated and observed mass usually means a modification, a cleaved signal peptide, or that the construct includes a tag.",
      },
    ],
    faqs: [
      {
        q: "How do I calculate the molecular weight of a protein from its sequence?",
        a: "Paste the amino acid sequence or a FASTA record into the box above. BioNexus sums the average residue masses and adds a water molecule for the termini, using Biopython ProtParam, and reports the result in daltons and kilodaltons.",
      },
      {
        q: "Does this match ExPASy ProtParam?",
        a: "Yes. Both use average isotopic residue masses plus one water molecule, so the values agree. BioNexus runs the calculation with Biopython, the standard Python implementation of the same method.",
      },
      {
        q: "Why does my protein run at a different size on a gel?",
        a: "Calculated mass assumes an unmodified chain. Glycosylation, phosphorylation, disulphide bonds, a tag, or a cleaved signal peptide will all change the observed size. Highly charged or proline-rich proteins also migrate anomalously on SDS-PAGE.",
      },
      {
        q: "Is this protein molecular weight calculator free?",
        a: "Yes. It is free, needs no account, and runs in your browser.",
      },
    ],
  },
  {
    slug: "isoelectric-point",
    metric: "isoelectric_point",
    h1: "Isoelectric point (pI) calculator",
    lede: "Paste an amino acid sequence or FASTA to get the theoretical isoelectric point and the net charge at pH 7, computed with Biopython ProtParam.",
    seo: {
      title: "Isoelectric Point Calculator — Free Online Protein pI from Sequence",
      description:
        "Calculate the theoretical isoelectric point (pI) of a protein from its amino acid sequence, free and online. Returns the pI and net charge at pH 7, computed with Biopython ProtParam. Useful for ion-exchange chromatography and isoelectric focusing.",
      keywords: [
        "protein pi calculator",
        "isoelectric point calculator",
        "pI calculator protein sequence",
        "theoretical pI online",
        "net charge at pH 7",
        "isoelectric focusing pI prediction",
      ],
    },
    sections: [
      {
        heading: "How the isoelectric point is calculated",
        body:
          "The pI is the pH at which the protein carries no net electrical charge. It is found by counting the ionisable groups — the side chains of aspartate, glutamate, cysteine, tyrosine, histidine, lysine and arginine, plus the free N- and C-termini — and solving for the pH at which their positive and negative contributions cancel. The calculation uses the pKa set built into Biopython ProtParam.",
      },
      {
        heading: "What the value is good for",
        body:
          "The pI tells you how the protein behaves in an electric field and in buffers of different pH. For ion-exchange chromatography, a buffer above the pI leaves the protein negatively charged and binding to an anion exchanger; below the pI it is positive and binds a cation exchanger. In isoelectric focusing the protein migrates until it reaches the pH matching its pI. Proteins are also least soluble near their pI, which matters when a sample precipitates unexpectedly.",
      },
      {
        heading: "Limits of a theoretical pI",
        body:
          "This is a sequence-based prediction, not a measurement. It treats every ionisable group as if it were freely exposed in solution, so buried residues, local electrostatic environments, bound ligands and post-translational modifications — phosphorylation especially — will shift the real value. Expect agreement within a few tenths of a pH unit for well-behaved soluble proteins, and larger deviations for membrane and heavily modified proteins.",
      },
    ],
    faqs: [
      {
        q: "How do I calculate the isoelectric point of a protein?",
        a: "Paste the amino acid sequence or FASTA above. BioNexus solves for the pH at which the net charge of the ionisable side chains and termini is zero, using the pKa values in Biopython ProtParam, and also reports the net charge at pH 7.",
      },
      {
        q: "What does the pI tell me about my protein?",
        a: "It is the pH at which the protein has no net charge. Above the pI the protein is negatively charged, below it positive. That determines which ion-exchange resin binds it, where it focuses on an IEF gel, and the pH at which it is least soluble.",
      },
      {
        q: "How accurate is a theoretical pI?",
        a: "For soluble, unmodified proteins it is usually within a few tenths of a pH unit of the measured value. Buried residues, bound ligands and modifications such as phosphorylation shift the real pI, so treat the prediction as a starting point for buffer selection rather than a measurement.",
      },
      {
        q: "Is this pI calculator free?",
        a: "Yes. It is free, needs no account, and runs in your browser.",
      },
    ],
  },
  {
    slug: "extinction-coefficient",
    metric: "extinction",
    h1: "Protein extinction coefficient calculator",
    lede: "Paste an amino acid sequence or FASTA to get the molar extinction coefficient at 280 nm and the A280 for a 1 mg/mL solution, computed with Biopython ProtParam.",
    seo: {
      title: "Protein Extinction Coefficient Calculator — ε and A280 from Sequence",
      description:
        "Calculate a protein's molar extinction coefficient at 280 nm and the absorbance of a 1 mg/mL solution, free and online. Reports values with cysteines reduced and as cystines, computed with Biopython ProtParam — for converting A280 readings into concentration.",
      keywords: [
        "protein extinction coefficient calculator",
        "molar extinction coefficient 280 nm",
        "A280 to concentration",
        "epsilon protein calculator",
        "nanodrop protein concentration",
        "extinction coefficient from sequence",
      ],
    },
    sections: [
      {
        heading: "How the extinction coefficient is calculated",
        body:
          "Absorbance at 280 nm comes almost entirely from tryptophan and tyrosine, with a small contribution from cystines (disulphide-bonded cysteine pairs). The molar extinction coefficient is the count of each multiplied by its known contribution and summed, following the Gill and von Hippel method that ProtParam implements. Two values are reported: one assuming all cysteines are reduced, and one assuming they are all paired as cystines. Use the reduced value if your buffer contains DTT or TCEP, and the cystine value for an oxidised, disulphide-bonded protein.",
      },
      {
        heading: "Turning A280 into a concentration",
        body:
          "Beer's law gives concentration as absorbance divided by the extinction coefficient and the path length. The 1 mg/mL figure on this page — sometimes written as the 0.1% absorbance — is the molar coefficient divided by the molecular weight, which is the number a NanoDrop needs to convert a reading into mg/mL. A protein with no tryptophan or tyrosine has an extinction coefficient near zero and cannot be quantified at 280 nm at all; use a colourimetric assay such as BCA or Bradford instead.",
      },
    ],
    faqs: [
      {
        q: "How do I calculate a protein's extinction coefficient?",
        a: "Paste the amino acid sequence or FASTA above. BioNexus counts the tryptophan, tyrosine and cysteine residues and applies the Gill and von Hippel method through Biopython ProtParam, reporting the molar coefficient at 280 nm both with cysteines reduced and as cystines.",
      },
      {
        q: "Should I use the reduced or the cystine value?",
        a: "Use the reduced value when the protein is in a reducing buffer containing DTT or TCEP, or when it has no disulphide bonds. Use the cystine value for a natively oxidised protein whose cysteines are paired.",
      },
      {
        q: "How do I convert A280 to protein concentration?",
        a: "Divide the absorbance by the extinction coefficient and the path length. For mg/mL, use the 1 mg/mL absorbance value on this page, which is the molar coefficient divided by the molecular weight — the figure a NanoDrop asks for.",
      },
      {
        q: "Why is my extinction coefficient zero?",
        a: "The protein contains no tryptophan or tyrosine, so it barely absorbs at 280 nm and cannot be quantified that way. Use a BCA or Bradford assay, or measure in the far UV, instead.",
      },
    ],
  },
];

export const calculatorBySlug = Object.fromEntries(calculators.map((c) => [c.slug, c])) as Record<string, Calculator>;
