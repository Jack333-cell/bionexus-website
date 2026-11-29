"use client";

import { useMemo, useState } from "react";
import Label from "./Label";
import { analyseDna } from "../lib/sequence.mjs";

const EXAMPLE = `>human_INS_CDS Homo sapiens preproinsulin coding sequence (example)
ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCCTTTGTGAACCAACACCTGTGCGGCTCACACCTGGTGGAAGCTCTCTACCTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGACCTGCAGGTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTGGCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAACAATGCTGTACCAGCATCTGCTCCCTCTACCAGCTGGAGAACTACTGCAACTAG`;

const COLORS: Record<string, string> = { A: "#2e9e6b", T: "#d1603d", G: "#0f8b8d", C: "#6b4fc7" };

type Result = {
  length: number;
  counts: Record<string, number>;
  ambiguous: number;
  gcPercent: number;
  tm: number | null;
  tmMethod: string;
  reverseComplement: string;
  translationFrame1: string;
  longestOrf: { frame: number; lengthAa: number; protein: string } | null;
};

function explain(r: Result): string {
  // Template-based explanation. In the full platform this paragraph is written by
  // the AI model, which receives ONLY the computed values above.
  const gc = r.gcPercent;
  const gcText =
    gc >= 60 ? "high, which often means stronger duplex stability and can make PCR harder (consider GC-rich PCR buffers or additives)"
    : gc <= 40 ? "low (AT-rich), which typically means lower duplex stability"
    : "moderate, within the range commonly seen in protein-coding regions of many genomes";
  const orf = r.longestOrf
    ? `The longest open reading frame is in frame ${r.longestOrf.frame > 0 ? "+" : ""}${r.longestOrf.frame} and would encode ${r.longestOrf.lengthAa} amino acids — a candidate coding region worth checking with BLAST.`
    : "No open reading frame of at least 10 codons was found, so this may be a non-coding or partial sequence.";
  return `This ${r.length.toLocaleString()} nt sequence has a GC content of ${gc}%, which is ${gcText}. ${orf}`;
}

export default function DnaDemo() {
  const [input, setInput] = useState(EXAMPLE);
  const [submitted, setSubmitted] = useState(EXAMPLE);

  const { result, error } = useMemo(() => {
    try {
      return { result: analyseDna(submitted) as Result, error: "" };
    } catch (e) {
      return { result: null, error: (e as Error).message };
    }
  }, [submitted]);

  const total = result ? result.length : 1;

  return (
    <div className="demo">
      <div className="panel">
        <h3>
          Your sequence <Label kind="data">Input</Label>
        </h3>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          spellCheck={false}
          aria-label="DNA sequence or FASTA"
        />
        <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={() => setSubmitted(input)}>Analyse sequence</button>
          <button className="btn btn-outline" onClick={() => { setInput(EXAMPLE); setSubmitted(EXAMPLE); }}>Load example</button>
          <button className="btn btn-outline" onClick={() => setInput("")}>Clear</button>
        </div>
        <p className="small" style={{ marginTop: 14 }}>
          Accepts raw sequence or FASTA (first record), IUPAC codes, RNA (U → T). Runs entirely in your browser — nothing is uploaded.
        </p>
      </div>

      <div className="panel">
        <h3>
          Results <Label kind="computed" />
        </h3>
        {error && <div className="err-box">{error}</div>}
        {result && (
          <>
            <div className="kv">
              <div><small>Length</small><strong>{result.length.toLocaleString()} nt</strong></div>
              <div><small>GC content</small><strong>{result.gcPercent}%</strong></div>
              <div><small>Tm</small><strong>{result.tm === null ? "—" : `${result.tm} °C`}</strong></div>
              <div><small>Longest ORF</small><strong>{result.longestOrf ? `${result.longestOrf.lengthAa} aa` : "none"}</strong></div>
              <div><small>ORF frame</small><strong>{result.longestOrf ? (result.longestOrf.frame > 0 ? "+" : "") + result.longestOrf.frame : "—"}</strong></div>
              <div><small>Ambiguous</small><strong>{result.ambiguous}</strong></div>
            </div>

            <p className="small" style={{ margin: "16px 0 0" }}>Base composition</p>
            <div className="bar" role="img" aria-label="Base composition bar">
              {(["A", "T", "G", "C"] as const).map((b) => (
                <span key={b} style={{ width: `${(100 * result.counts[b]) / total}%`, background: COLORS[b] }} />
              ))}
            </div>
            <div className="legend">
              {(["A", "T", "G", "C"] as const).map((b) => (
                <span key={b}><i style={{ background: COLORS[b] }} />{b}: {result.counts[b]} ({((100 * result.counts[b]) / total).toFixed(1)}%)</span>
              ))}
            </div>

            {result.longestOrf && (
              <>
                <p className="small" style={{ margin: "16px 0 6px" }}>Longest ORF protein (standard code)</p>
                <div className="mono-box">{result.longestOrf.protein}</div>
              </>
            )}
            <p className="small" style={{ margin: "14px 0 6px" }}>Reverse complement</p>
            <div className="mono-box">{result.reverseComplement}</div>
            <p className="small" style={{ margin: "10px 0 0" }}>Tm method: {result.tmMethod}</p>

            <div style={{ marginTop: 20 }}>
              <Label kind="ai">Explanation · preview</Label>
              <p style={{ margin: "10px 0 0", borderLeft: "3px solid var(--ai)", paddingLeft: 12, color: "var(--ink-2)" }}>
                {explain(result)}
              </p>
              <p className="small" style={{ marginTop: 8 }}>
                In the full platform this explanation is written by an AI model that sees only the computed values — it never calculates them.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
