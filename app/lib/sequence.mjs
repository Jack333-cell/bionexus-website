// Deterministic DNA sequence calculations for the website demo.
// These run in the browser and are exact arithmetic — no AI involved.
// The full platform will use Biopython on the server for the same values.

const IUPAC = /^[ACGTRYSWKMBDHVN]+$/;

const CODONS = {
  TTT: "F", TTC: "F", TTA: "L", TTG: "L", CTT: "L", CTC: "L", CTA: "L", CTG: "L",
  ATT: "I", ATC: "I", ATA: "I", ATG: "M", GTT: "V", GTC: "V", GTA: "V", GTG: "V",
  TCT: "S", TCC: "S", TCA: "S", TCG: "S", CCT: "P", CCC: "P", CCA: "P", CCG: "P",
  ACT: "T", ACC: "T", ACA: "T", ACG: "T", GCT: "A", GCC: "A", GCA: "A", GCG: "A",
  TAT: "Y", TAC: "Y", TAA: "*", TAG: "*", CAT: "H", CAC: "H", CAA: "Q", CAG: "Q",
  AAT: "N", AAC: "N", AAA: "K", AAG: "K", GAT: "D", GAC: "D", GAA: "E", GAG: "E",
  TGT: "C", TGC: "C", TGA: "*", TGG: "W", CGT: "R", CGC: "R", CGA: "R", CGG: "R",
  AGT: "S", AGC: "S", AGA: "R", AGG: "R", GGT: "G", GGC: "G", GGA: "G", GGG: "G",
};

const COMPLEMENT = {
  A: "T", T: "A", G: "C", C: "G", R: "Y", Y: "R", S: "S", W: "W",
  K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N",
};

export function cleanSequence(input) {
  let text = String(input ?? "").trim();
  if (text.startsWith(">")) {
    // FASTA: keep the first record only
    const lines = text.split(/\r?\n/);
    const body = [];
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].startsWith(">")) break;
      body.push(lines[i]);
    }
    text = body.join("");
  }
  const seq = text.replace(/[\s\d]/g, "").toUpperCase().replace(/U/g, "T");
  if (!seq) throw new Error("Paste a DNA sequence to analyse.");
  if (!IUPAC.test(seq)) {
    const bad = [...new Set(seq.replace(/[ACGTRYSWKMBDHVN]/g, ""))].join(", ");
    throw new Error(`Invalid DNA characters: ${bad}`);
  }
  if (seq.length > 100000) throw new Error("The web demo accepts up to 100,000 nt.");
  return seq;
}

export function reverseComplement(seq) {
  let out = "";
  for (let i = seq.length - 1; i >= 0; i--) out += COMPLEMENT[seq[i]] ?? "N";
  return out;
}

export function translate(seq, frame = 0) {
  let prot = "";
  for (let i = frame; i + 3 <= seq.length; i += 3) prot += CODONS[seq.slice(i, i + 3)] ?? "X";
  return prot;
}

export function longestOrf(seq, minAa = 1) {
  let best = null;
  const strands = [
    [1, seq],
    [-1, reverseComplement(seq)],
  ];
  for (const [strand, s] of strands) {
    for (let f = 0; f < 3; f++) {
      const prot = translate(s, f);
      let start = -1;
      for (let i = 0; i < prot.length; i++) {
        if (start < 0 && prot[i] === "M") start = i;
        if (start >= 0 && prot[i] === "*") {
          const len = i - start;
          if (len >= minAa && (!best || len > best.lengthAa)) {
            best = { frame: strand * (f + 1), lengthAa: len, protein: prot.slice(start, i) };
          }
          start = -1;
        }
      }
    }
  }
  return best;
}

export function analyseDna(input) {
  const seq = cleanSequence(input);
  const counts = { A: 0, C: 0, G: 0, T: 0 };
  for (const b of seq) if (b in counts) counts[b]++;
  const definite = counts.A + counts.C + counts.G + counts.T;
  const ambiguous = seq.length - definite;
  const gcPercent = definite ? (100 * (counts.G + counts.C)) / definite : 0;
  // Wallace rule (2(A+T) + 4(G+C)) is only meaningful for short oligos (< 14 nt);
  // the basic GC formula is used for 14–70 nt. Longer sequences: not reported.
  let tm = null;
  let tmMethod = "Not reported for sequences > 70 nt or with ambiguous bases";
  if (ambiguous === 0 && seq.length < 14) {
    tm = 2 * (counts.A + counts.T) + 4 * (counts.G + counts.C);
    tmMethod = "Wallace rule: 2(A+T) + 4(G+C)";
  } else if (ambiguous === 0 && seq.length <= 70) {
    tm = 64.9 + (41 * (counts.G + counts.C - 16.4)) / seq.length;
    tmMethod = "Basic GC formula: 64.9 + 41(G+C−16.4)/N";
  }
  return {
    sequence: seq,
    length: seq.length,
    counts,
    ambiguous,
    gcPercent: Math.round(gcPercent * 100) / 100,
    tm: tm === null ? null : Math.round(tm * 10) / 10,
    tmMethod,
    reverseComplement: reverseComplement(seq),
    translationFrame1: translate(seq, 0),
    longestOrf: longestOrf(seq, 10),
  };
}
