export function cleanSequence(input: string): string;
export function reverseComplement(seq: string): string;
export function translate(seq: string, frame?: number): string;
export function longestOrf(seq: string, minAa?: number): { frame: number; lengthAa: number; protein: string } | null;
export function analyseDna(input: string): {
  sequence: string;
  length: number;
  counts: { A: number; C: number; G: number; T: number };
  ambiguous: number;
  gcPercent: number;
  tm: number | null;
  tmMethod: string;
  reverseComplement: string;
  translationFrame1: string;
  longestOrf: { frame: number; lengthAa: number; protein: string } | null;
};
