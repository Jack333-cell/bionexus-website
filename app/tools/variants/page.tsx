"use client";

import { useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, BarChart, ChartCard, ErrorBox, Metric, saveBlob } from "../components";
import { ApiError, mdTable } from "../lib";
import { GalaxyHandoff } from "../Handoff";

type Stats = {
  records: number; samples: string[]; types: Record<string, number>; multiallelic: number; ti: number; tv: number; ti_tv: number | null;
  substitutions: Record<string, number>; indel_lengths: Record<string, number>; per_chromosome: Record<string, number>; filters: Record<string, number>;
  qual: { n: number; min: number; median: number; max: number } | null; genotypes: Record<string, Record<string, number>>;
};
type Ann = { input: string; location: string; alleles: string; most_severe: string; gene: string; impact: string; hgvsc: string; hgvsp: string;
  sift: string; polyphen: string; known: string[]; clin_sig: string[] };
type Res = { stats: Stats; annotation: Ann[]; annotation_error: string; annotated: number };

const IMPACT: Record<string, string> = { HIGH: "#C0392B", MODERATE: "#E67E22", LOW: "#2E8B57", MODIFIER: "#8a9a98" };
const bars = (o: Record<string, number>) => Object.entries(o).map(([label, value]) => ({ label, value }));
// Keep bar charts with few bars compact instead of stretching each bar across the page.
const Fit = ({ n, children }: { n: number; children: React.ReactNode }) => <div style={{ maxWidth: Math.max(260, n * 64) }}>{children}</div>;
const csvOf = (o: Record<string, number>, h: string) => [`${h},count`, ...Object.entries(o).map(([k, v]) => `${k},${v}`)].join("\n");

async function post(form: FormData): Promise<Res> {
  let r: Response;
  try { r = await fetch("/api/py/vcf", { method: "POST", body: form }); } catch { throw new ApiError("Can't reach BioNexus — check your connection.", 0); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(body.error || `Something went wrong (${r.status}).`, r.status, body.details || "");
  return body as Res;
}

export default function VariantsPage() {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [annotate, setAnnotate] = useState(true);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [sample, setSample] = useState("sample1");
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async (t = text, f = file) => {
    setBusy(true); setErr(null); setRes(null);
    const form = new FormData();
    if (f) form.append("file", f); else form.append("text", t);
    form.append("annotate", String(annotate));
    try { setRes(await post(form)); } catch (e) { setErr(e as Error); }
    setBusy(false);
  };
  const example = async () => {
    const t = await (await fetch("/api/py/vcf/example")).text();
    setFile(null); if (fileRef.current) fileRef.current.value = ""; setText(t); run(t, null);
  };
  const s = res?.stats;

  return (
    <>
      <h1 className="tools-title">🔬 Variant analysis (VCF)</h1>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>
          Upload a VCF (or .vcf.gz, up to 8 MB) from GATK, bcftools or DeepVariant, or paste records. BioNexus computes summary statistics and
          annotates up to 200 variants with <b>Ensembl VEP</b> (human, GRCh38).
        </p>
        <textarea className="input" rows={6} style={{ width: "100%", fontFamily: "monospace" }} value={text} disabled={!!file}
          onChange={(e) => setText(e.target.value)} placeholder={"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n11\t5227002\trs334\tT\tA\t.\tPASS\t."} aria-label="VCF text" />
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <input ref={fileRef} type="file" accept=".vcf,.gz,.txt" onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label="Upload VCF" />
          {file && <button className="btn btn-outline btn-sm" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ""; }}>Clear file</button>}
          <label className="small"><input type="checkbox" checked={annotate} onChange={(e) => setAnnotate(e.target.checked)} /> Annotate with Ensembl VEP</label>
        </div>
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={busy || (!file && !text.trim())} onClick={() => run()}>{busy ? "Analysing…" : "Analyse VCF"}</button>
          <button className="btn btn-outline" onClick={example}>Example: 24 well-known variants</button>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>Don&apos;t upload identifiable patient data. Not for clinical diagnosis.</p>
      </div>
      <ErrorBox error={err} />
      {s && res && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="computed">Computed · VCF statistics (BioNexus)</Label>
            <div className="metric-grid">
              <Metric label="Records" value={s.records.toLocaleString()} />
              <Metric label="SNVs" value={(s.types.SNV || 0).toLocaleString()} />
              <Metric label="Indels" value={((s.types.insertion || 0) + (s.types.deletion || 0)).toLocaleString()} />
              <Metric label="Ti/Tv ratio" value={s.ti_tv ?? "—"} hint={`${s.ti} transitions / ${s.tv} transversions. Whole genomes ≈ 2.0–2.1, exomes ≈ 2.8–3.3.`} />
              <Metric label="Multi-allelic sites" value={s.multiallelic} />
              <Metric label="Samples" value={s.samples.length || "sites only"} />
            </div>
            {s.qual && <p className="small">QUAL: min {s.qual.min}, median {s.qual.median}, max {s.qual.max} ({s.qual.n} records with a value).</p>}
            <p className="small"><b>FILTER:</b> {Object.entries(s.filters).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
            {Object.keys(s.genotypes).length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table className="data-table"><thead><tr><th>Sample</th><th>Het</th><th>Hom-alt</th><th>Hom-ref</th><th>Missing</th><th>Het/Hom-alt</th></tr></thead>
                  <tbody>{Object.entries(s.genotypes).slice(0, 50).map(([n, g]) => (
                    <tr key={n}><td>{n}</td><td>{g.het || 0}</td><td>{g.hom_alt || 0}</td><td>{g.hom_ref || 0}</td><td>{g.missing || 0}</td>
                      <td>{g.hom_alt ? ((g.het || 0) / g.hom_alt).toFixed(2) : "—"}</td></tr>
                  ))}</tbody></table>
              </div>
            )}
          </div>
          <ChartCard title="Variants per chromosome" file="vcf_per_chromosome" csv={csvOf(s.per_chromosome, "chromosome")}>
            <Fit n={Object.keys(s.per_chromosome).length}><BarChart data={bars(s.per_chromosome)} /></Fit>
          </ChartCard>
          <ChartCard title="Base substitutions (SNVs)" file="vcf_substitutions" note="Teal = transitions (A>G, G>A, C>T, T>C); orange = transversions." csv={csvOf(s.substitutions, "substitution")}>
            <Fit n={Object.keys(s.substitutions).length}><BarChart data={bars(s.substitutions)} colors={Object.fromEntries(Object.keys(s.substitutions).map((k) => [k, ["A>G", "G>A", "C>T", "T>C"].includes(k) ? "#1597a3" : "#E67E22"]))} /></Fit>
          </ChartCard>
          {Object.keys(s.indel_lengths).length > 0 && (
            <ChartCard title="Indel length (bp; negative = deletion)" file="vcf_indel_lengths" csv={csvOf(s.indel_lengths, "length")}>
              <Fit n={Object.keys(s.indel_lengths).length}><BarChart data={bars(s.indel_lengths)} /></Fit>
            </ChartCard>
          )}
          {(res.annotation.length > 0 || res.annotation_error) && (
            <div className="panel" style={{ marginTop: 14 }}>
              <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Variant effects</h3>
              <Label kind="computed">Computed · Ensembl Variant Effect Predictor (GRCh38)</Label>
              {res.annotation_error && <p className="small" style={{ color: "#b00020" }}>{res.annotation_error}</p>}
              {res.annotation.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table className="data-table"><thead><tr><th>Variant</th><th>Gene</th><th>Consequence</th><th>Impact</th><th>Protein change</th><th>SIFT / PolyPhen</th><th>ClinVar (known)</th></tr></thead>
                    <tbody>{res.annotation.map((a, i) => (
                      <tr key={i}><td className="small">{a.location} {a.alleles}<br />{a.known.join(", ")}</td><td><b>{a.gene || "—"}</b></td>
                        <td>{a.most_severe.replace(/_/g, " ")}</td><td style={{ color: IMPACT[a.impact], fontWeight: 600 }}>{a.impact}</td>
                        <td className="small">{a.hgvsp || a.hgvsc || "—"}</td><td className="small">{[a.sift, a.polyphen].filter(Boolean).join(" / ") || "—"}</td>
                        <td className="small">{a.clin_sig.join(", ") || "—"}</td></tr>
                    ))}</tbody></table>
                </div>
              )}
              {s.records > res.annotated && res.annotated > 0 && <p className="small">Annotated the first {res.annotated} of {s.records.toLocaleString()} records.</p>}
              <p className="small" style={{ marginBottom: 0 }}>Predictions and ClinVar labels are for research; they are not a clinical interpretation.</p>
            </div>
          )}
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: "VCF summary and variant effects", kind: "Variant analysis",
              computed: mdTable([["Records", s.records], ["SNVs", s.types.SNV || 0], ["Insertions", s.types.insertion || 0], ["Deletions", s.types.deletion || 0],
                ["Ti/Tv", s.ti_tv ?? "—"], ["Samples", s.samples.length]]) + (res.annotation.length ? "\n\n" + mdTable(res.annotation.slice(0, 25).map((a) =>
                  [`${a.location} ${a.alleles}`, `${a.gene} · ${a.most_severe} · ${a.impact}${a.hgvsp ? ` · ${a.hgvsp}` : ""}`] as [string, string])) : ""),
              software: "BioNexus VCF statistics; Ensembl VEP REST (GRCh38)", ai_text: "", ai_model: "", sources: ["https://www.ensembl.org/info/docs/tools/vep/index.html"],
            })} />
          </div>
        </>
      )}
      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>Call variants from raw reads with GATK</h3>
        <p className="small">GATK needs your FASTQ/BAM files, a reference genome and hours of compute, so it runs on your own computer, an HPC cluster or Galaxy.
          Download a ready-made GATK4 Best Practices script (align → mark duplicates → BQSR → HaplotypeCaller → genotype → filter), then bring the VCF back here.</p>
        <div className="row-wrap">
          <input className="input" style={{ maxWidth: 200 }} value={sample} onChange={(e) => setSample(e.target.value)} aria-label="Sample name" />
          <button className="btn btn-outline" onClick={async () => {
            const r = await fetch(`/api/py/vcf/gatk-script?sample=${encodeURIComponent(sample)}`);
            saveBlob(await r.blob(), "gatk_germline_bestpractices.sh");
          }}>Download GATK script</button>
        </div>
      </div>
      <GalaxyHandoff tutorial="variants" note="Galaxy has GATK, FreeBayes, bcftools and SnpEff/VEP with free compute for whole exomes." />
    </>
  );
}
