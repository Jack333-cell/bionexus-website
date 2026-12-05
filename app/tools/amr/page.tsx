"use client";

import { useState } from "react";
import Label from "../../components/Label";
import { AddToReport, BarChart, ChartCard, ErrorBox, Metric, saveBlob } from "../components";
import { api, mdTable } from "../lib";
import { GalaxyHandoff } from "../Handoff";

type Hit = {
  query: string; where: string; acc: string; gene: string; family: string; product: string; type: string; subtype: string; class: string; subclass: string;
  scope: string; refseq: string; pubmed: string; identity: number; ref_coverage: number; align_len: number; score: number;
  query_start: number; query_end: number; ref_start: number; ref_end: number; ref_length: number; call: string;
};
type Res = { hits: Hit[]; scanned: { proteins: number; orfs: number; bases: number }; classes: Record<string, string[]>;
  database: string; n_references: number; method: string; fetched: string };

const CALL_COLORS: Record<string, string> = { "Exact match": "#1e8449", "Close match": "#2E8B57", "Homologue (lower identity)": "#E67E22", "Partial match": "#8a9a98" };
const TYPE_LABEL: Record<string, string> = { AMR: "Antimicrobial resistance", VIRULENCE: "Virulence", STRESS: "Stress (metal/biocide/heat)" };

export default function AmrPage() {
  const [text, setText] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  const run = async (input = text) => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await api<Res>("amr", { json: { text: input } })); } catch (e) { setErr(e as Error); }
    setBusy(false);
  };
  const tsv = (r: Res) => ["query\tregion\tgene\tproduct\ttype\tclass\tsubclass\tidentity\tref_coverage\tcall\treference",
    ...r.hits.map((h) => [h.query, h.where, h.gene, h.product, h.type, h.class, h.subclass, (h.identity * 100).toFixed(1), (h.ref_coverage * 100).toFixed(1), h.call, h.acc].join("\t"))].join("\n");

  return (
    <>
      <h1 className="tools-title">🦠 Antimicrobial resistance genes</h1>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>
          Screen a bacterial protein, gene, plasmid or contig (DNA or protein, FASTA or plain, up to 300 kb), or type a GenBank accession.
          Sequences are compared with the <b>NCBI AMRFinderPlus reference database</b> (resistance, virulence and stress genes).
        </p>
        <textarea className="input" rows={7} style={{ width: "100%", fontFamily: "monospace" }} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={">contig_1\nATGAGTATTCAACATTTCCGTGTCGCCCTTATTCCC...\n\nor a GenBank accession, e.g. J01749.1"} aria-label="Sequence or accession" />
        <div className="row-wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={() => run()}>{busy ? "Screening…" : "Screen for AMR genes"}</button>
          <button className="btn btn-outline" onClick={() => { setText("J01749.1"); run("J01749.1"); }}>Example: plasmid pBR322 (J01749.1)</button>
        </div>
      </div>
      <ErrorBox error={err} />
      {res && (
        <div className="panel" style={{ marginTop: 14 }}>
          <Label kind="computed">Computed · alignment against {res.database}</Label>
          {res.fetched && <p className="small">Fetched from NCBI: {res.fetched}</p>}
          <div className="metric-grid">
            <Metric label="Input" value={res.scanned.bases ? `${res.scanned.bases.toLocaleString()} bp · ${res.scanned.orfs} ORFs` : `${res.scanned.proteins} protein(s)`} />
            <Metric label="Genes found" value={res.hits.length} />
            <Metric label="Resistance classes" value={Object.keys(res.classes).length} />
            <Metric label="Reference proteins" value={res.n_references.toLocaleString()} />
          </div>
          {Object.keys(res.classes).length > 0 && (
            <p><b>Predicted resistance (exact/close matches):</b>{" "}
              {Object.entries(res.classes).map(([c, g]) => <span key={c} className="label label-computed" style={{ marginRight: 6 }}>{c.toLowerCase()} — {g.join(", ")}</span>)}
            </p>
          )}
          {res.hits.length === 0 ? <p className="small">No resistance, virulence or stress genes matched (identity ≥ 35% over ≥ 40% of a reference protein).</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="data-table"><thead><tr><th>Gene</th><th>Product</th><th>Class</th><th>Identity</th><th>Coverage</th><th>Call</th><th>Where</th></tr></thead>
                <tbody>{res.hits.map((h, i) => (
                  <tr key={i}><td><b>{h.gene}</b><div className="small">{TYPE_LABEL[h.type] || h.type}</div></td><td>{h.product}</td>
                    <td className="small">{h.class.toLowerCase()}{h.subclass && h.subclass !== h.class ? ` / ${h.subclass.toLowerCase()}` : ""}</td>
                    <td>{(h.identity * 100).toFixed(1)}%</td><td>{(h.ref_coverage * 100).toFixed(1)}%</td>
                    <td style={{ color: CALL_COLORS[h.call], fontWeight: 600 }}>{h.call}</td>
                    <td className="small">{h.query.slice(0, 30)}{h.where && <> · {h.where}</>}<br />
                      <a href={`https://www.ncbi.nlm.nih.gov/protein/${h.acc}`} target="_blank" rel="noopener">{h.acc}</a></td></tr>
                ))}</tbody></table>
            </div>
          )}
          {res.hits.length > 1 && (
            <ChartCard title="Identity to the closest reference" file="amr_identity" note="Percent identity of each hit to its best NCBI reference protein."
              csv={["gene,identity", ...res.hits.map((h) => `${h.gene},${(h.identity * 100).toFixed(1)}`)].join("\n")}>
              <div style={{ maxWidth: Math.max(260, Math.min(res.hits.length, 14) * 70) }}>
                <BarChart data={res.hits.slice(0, 14).map((h) => ({ label: h.gene.slice(0, 9), value: +(h.identity * 100).toFixed(1) }))} unit="%" />
              </div>
            </ChartCard>
          )}
          <p className="small"><b>Method.</b> {res.method} Exact = 100% identity over the full reference; Close = ≥ 90% identity and coverage.
            Point-mutation resistance (e.g. gyrA, parC, 23S rRNA) is not checked here. Genotype predicts, but does not prove, a resistant phenotype — confirm with susceptibility testing.</p>
          <div className="row-wrap">
            <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([tsv(res)], { type: "text/tab-separated-values" }), "bionexus_amr_hits.tsv")}>Download table (TSV)</button>
          </div>
          <div style={{ marginTop: 10 }}>
            <AddToReport build={() => ({
              title: "Antimicrobial resistance gene screen", kind: "AMR screen",
              computed: mdTable(res.hits.map((h) => [`${h.gene} (${h.class.toLowerCase()})`, `${h.call}: ${(h.identity * 100).toFixed(1)}% identity, ${(h.ref_coverage * 100).toFixed(1)}% coverage of ${h.acc}${h.where ? ` at ${h.where}` : ""}`] as [string, string])),
              software: `${res.database} (public domain); ${res.method}`, ai_text: "", ai_model: "",
              sources: ["https://www.ncbi.nlm.nih.gov/pathogens/antimicrobial-resistance/AMRFinder/"],
            })} />
          </div>
        </div>
      )}
      <GalaxyHandoff tutorial="amr" note="Galaxy runs the full AMRFinderPlus program (including point mutations) on whole genome assemblies." />
      <p className="small" style={{ marginTop: 14 }}>
        Reference data: NCBI Reference Gene Catalog / AMRFinderPlus database (Feldgarden et al. 2021, Sci Rep 11:12728), a U.S. Government work in the public domain.
        Used in place of CARD, whose licence does not allow use by commercial organisations without permission.
      </p>
    </>
  );
}
