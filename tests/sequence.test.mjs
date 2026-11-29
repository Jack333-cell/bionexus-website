import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseDna, cleanSequence, reverseComplement, translate } from "../app/lib/sequence.mjs";

test("cleans whitespace, numbers, lowercase and RNA", () => {
  assert.equal(cleanSequence("  1 atg cgu\n10 aa "), "ATGCGTAA");
});

test("reads the first FASTA record", () => {
  assert.equal(cleanSequence(">seq1 test\nATGC\nGG\n>seq2\nTTTT"), "ATGCGG");
});

test("rejects protein / invalid characters", () => {
  assert.throws(() => cleanSequence("MKLQEFP"), /Invalid DNA characters/);
});

test("reverse complement", () => {
  assert.equal(reverseComplement("ATGCCGTA"), "TACGGCAT");
});

test("standard-code translation", () => {
  assert.equal(translate("ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG"), "MAIVMGR*KGAR*");
});

test("GC content and counts", () => {
  const r = analyseDna("GGCCAATT");
  assert.equal(r.gcPercent, 50);
  assert.deepEqual(r.counts, { A: 2, C: 2, G: 2, T: 2 });
  assert.equal(r.tm, 24); // Wallace: 2*4 + 4*4
});

test("longest ORF found on reverse strand", () => {
  // reverse complement of ATG AAA AAA AAA AAA AAA AAA AAA AAA AAA TAA
  const fwd = "ATG" + "AAA".repeat(10) + "TAA";
  const r = analyseDna(reverseComplement(fwd));
  assert.equal(r.longestOrf.frame < 0, true);
  assert.equal(r.longestOrf.protein, "M" + "K".repeat(10));
});
