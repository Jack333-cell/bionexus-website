"use client";

// Stage 2 database views: Ensembl (genes + Variant Effect Predictor), AlphaFold DB, InterPro (+ InterProScan), Reactome.

import { useEffect, useMemo, useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ChartCard, ErrorBox, LineChart, Metric } from "../components";
import { api, mdTable } from "../lib";
import MolViewer from "../MolViewer";
import { PymolButton } from "../Handoff";

type Open = (tab: string, q: string) => void;

function useLookup<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    (async () => {
      setBusy(true); setErr(null); setData(null);
      try { const d = await api<T>(path); if (live) setData(d); } catch (e) { if (live) setErr(e as Error); }
      if (live) setBusy(false);
    })();
    return () => { live = false; };
  }, [path]);
  return { data, busy, err };
}

const ext = (href: string, text: string) => <a href={href} target="_blank" rel="noopener">{text}</a>;

/* ---------------- Ensembl ---------------- */
type Gene = {
  id: string; symbol: string; description: string; biotype: string; species: string; assembly: string; location: string; strand: number;
  length_bp: number; canonical_transcript: string; url: string;
  transcripts: { id: string; name: string; biotype: string; length: number; exons: number; protein: string; protein_length: number | null; canonical: boolean }[];
  orthologues: { species: string; id: string; type: string }[];
};
type Vep = {
  input: string; id: string; most_severe: string; location: string; alleles: string; assembly: string; variant_class: string; url: string; n_consequences: number;
  consequences: { gene: string; transcript: string; canonical: boolean; mane: string; consequence: string; impact: string; allele: string; hgvsc: string; hgvsp: string; sift: string; polyphen: string }[];
  colocated: { id: string; clin_sig: string; gnomad_af: Record<string, number>; somatic: boolean; pubmed: number[] }[];
};
const IMPACT: Record<string, string> = { HIGH: "#C0392B", MODERATE: "#E67E22", LOW: "#2E8B57", MODIFIER: "#8a9a98" };
const isVariant = (q: string) => /^rs\d+$/i.test(q) || /^(chr)?[0-9XYMT]{1,2}[:\s_-]+\d+[:\s_-]+[ACGT]+[:\s_>/-]+[ACGT]+$/i.test(q) || /:[cgpn]\./.test(q);

export function EnsemblView({ q, open }: { q: string; open: Open }) {
  const [species, setSpecies] = useState("homo_sapiens");
  const variant = isVariant(q.trim());
  const gene = useLookup<Gene>(q.trim() && !variant ? `ensembl/gene?q=${encodeURIComponent(q.trim())}&species=${species}` : null);
  const vep = useLookup<Vep>(q.trim() && variant ? `ensembl/vep?q=${encodeURIComponent(q.trim())}` : null);
  const g = gene.data, v = vep.data;
  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <label className="small">Species (genes){" "}
          <select value={species} onChange={(e) => setSpecies(e.target.value)}>
            <option value="homo_sapiens">Human</option><option value="mus_musculus">Mouse</option><option value="rattus_norvegicus">Rat</option>
            <option value="danio_rerio">Zebrafish</option><option value="gallus_gallus">Chicken</option><option value="drosophila_melanogaster">Fruit fly</option>
            <option value="caenorhabditis_elegans">C. elegans</option><option value="saccharomyces_cerevisiae">Yeast</option>
          </select>
        </label>
        <span className="small">Variants (rsID, HGVS or chr:pos:ref:alt) are annotated on human GRCh38 with Ensembl VEP.</span>
      </div>
      <ErrorBox error={gene.err || vep.err} />
      {(gene.busy || vep.busy) && <p className="small">{variant ? "Running Ensembl VEP…" : "Looking up Ensembl…"}</p>}
      {g && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.25rem" }}>{g.symbol} · {g.description}</h2>
          <Label kind="data">Database · Ensembl ({g.assembly})</Label>
          <div className="metric-grid">
            <Metric label="Ensembl ID" value={g.id} />
            <Metric label="Location" value={`${g.location} (${g.strand > 0 ? "+" : "−"})`} />
            <Metric label="Gene length" value={`${g.length_bp.toLocaleString()} bp`} />
            <Metric label="Biotype" value={g.biotype.replace(/_/g, " ")} />
            <Metric label="Transcripts" value={g.transcripts.length} />
          </div>
          <details open>
            <summary><b>Transcripts ({g.transcripts.length})</b></summary>
            <div style={{ overflowX: "auto" }}>
              <table className="data-table"><thead><tr><th>Transcript</th><th>Name</th><th>Biotype</th><th>Length (bp)</th><th>Exons</th><th>Protein</th></tr></thead>
                <tbody>{g.transcripts.slice(0, 40).map((t) => (
                  <tr key={t.id}><td>{t.id}{t.canonical && <b title="Ensembl canonical"> ★</b>}</td><td>{t.name}</td><td>{t.biotype.replace(/_/g, " ")}</td>
                    <td>{t.length?.toLocaleString()}</td><td>{t.exons}</td><td>{t.protein ? `${t.protein} (${t.protein_length} aa)` : "—"}</td></tr>
                ))}</tbody></table>
            </div>
            <p className="small">★ Ensembl canonical transcript.{g.transcripts.length > 40 ? ` Showing 40 of ${g.transcripts.length}.` : ""}</p>
          </details>
          {g.orthologues.length > 0 && (
            <details>
              <summary><b>Orthologues in model organisms ({g.orthologues.length})</b></summary>
              <table className="data-table"><thead><tr><th>Species</th><th>Gene</th><th>Relationship</th></tr></thead>
                <tbody>{g.orthologues.map((o) => <tr key={o.id}><td>{o.species}</td><td>{o.id}</td><td>{o.type}</td></tr>)}</tbody></table>
              <p className="small">From Ensembl Compara gene trees.</p>
            </details>
          )}
          <div className="row-wrap" style={{ marginTop: 12 }}>
            {g.species === "homo_sapiens" && <button className="btn btn-outline btn-sm" onClick={() => open("uniprot", g.symbol)}>UniProt</button>}
            {g.species === "homo_sapiens" && <button className="btn btn-outline btn-sm" onClick={() => open("alphafold", g.symbol)}>AlphaFold model</button>}
            {g.species === "homo_sapiens" && <button className="btn btn-outline btn-sm" onClick={() => open("reactome", g.symbol)}>Reactome pathways</button>}
            {g.species === "homo_sapiens" && <button className="btn btn-outline btn-sm" onClick={() => open("clinvar", g.symbol)}>ClinVar variants</button>}
            <a className="btn btn-outline btn-sm" href={g.url} target="_blank" rel="noopener">Open on Ensembl</a>
          </div>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `Ensembl — ${g.symbol} (${g.id})`, kind: "Ensembl gene",
              computed: mdTable([["Ensembl ID", g.id], ["Symbol", g.symbol], ["Description", g.description], ["Location", `${g.location} (${g.assembly})`],
                ["Biotype", g.biotype], ["Transcripts", g.transcripts.length], ["Canonical transcript", g.canonical_transcript]]),
              software: "Ensembl REST API", ai_text: "", ai_model: "", sources: [g.url],
            })} />
          </div>
        </div>
      )}
      {v && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.2rem" }}>{v.id || v.input}: {v.most_severe.replace(/_/g, " ")}</h2>
          <Label kind="computed">Computed · Ensembl Variant Effect Predictor</Label>
          <div className="metric-grid">
            <Metric label="Location" value={`${v.location} (${v.assembly})`} />
            <Metric label="Alleles" value={v.alleles} />
            <Metric label="Class" value={v.variant_class || "—"} />
            <Metric label="Transcripts affected" value={v.n_consequences} />
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="data-table"><thead><tr><th>Gene / transcript</th><th>Consequence</th><th>Impact</th><th>Change</th><th>SIFT</th><th>PolyPhen</th></tr></thead>
              <tbody>{v.consequences.slice(0, 25).map((c, i) => (
                <tr key={i}><td><b>{c.gene}</b> {c.transcript}{c.canonical && " ★"}{c.mane && <span className="small"> MANE {c.mane}</span>}</td>
                  <td>{c.consequence.replace(/_/g, " ")}</td><td style={{ color: IMPACT[c.impact], fontWeight: 600 }}>{c.impact}</td>
                  <td className="small">{c.hgvsp.split(":")[1] || c.hgvsc.split(":")[1] || "—"}</td><td className="small">{c.sift || "—"}</td><td className="small">{c.polyphen || "—"}</td></tr>
              ))}</tbody></table>
          </div>
          {v.colocated.length > 0 && (
            <p className="small"><b>Known variants at this position:</b> {v.colocated.map((c) => (
              <span key={c.id}>{c.id}{c.clin_sig && ` (${c.clin_sig.replace(/_/g, " ")})`}
                {Object.keys(c.gnomad_af).length > 0 && ` · gnomAD AF ${Object.entries(c.gnomad_af).map(([a, f]) => `${a}: ${f}`).join(", ")}`}; </span>
            ))}</p>
          )}
          <p className="small">★ canonical transcript. VEP predictions (SIFT, PolyPhen) are computational and are not a clinical interpretation.</p>
          <div className="row-wrap">
            {v.id?.startsWith("rs") && <button className="btn btn-outline btn-sm" onClick={() => open("clinvar", v.id)}>ClinVar record</button>}
            {v.url && <a className="btn btn-outline btn-sm" href={v.url} target="_blank" rel="noopener">Open on Ensembl</a>}
          </div>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `Variant effect — ${v.id || v.input}`, kind: "Ensembl VEP",
              computed: mdTable([["Variant", v.id || v.input], ["Location", `${v.location} (${v.assembly})`], ["Alleles", v.alleles], ["Most severe consequence", v.most_severe],
                ...v.consequences.filter((c) => c.canonical).slice(0, 5).map((c) => [`${c.gene} ${c.transcript}`, `${c.consequence} · ${c.impact} · ${c.hgvsp || c.hgvsc} · SIFT ${c.sift || "—"}`] as [string, string])]),
              software: "Ensembl Variant Effect Predictor (REST API, GRCh38)", ai_text: "", ai_model: "", sources: v.url ? [v.url] : [],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- AlphaFold DB ---------------- */
type AF = {
  accession: string; entry: string; name: string; gene: string; organism: string; length: number; version: number; created: string;
  mean_plddt: number; plddt: number[]; bands: { band: string; residues: number; fraction: number }[];
  pdb_url: string; cif_url: string; pae_image: string; url: string; source: string;
};
const PLDDT_COLORS = ["#0053D6", "#65CBF3", "#FFDB13", "#FF7D45"];

export function AlphaFoldView({ q, open }: { q: string; open: Open }) {
  const { data: a, busy, err } = useLookup<AF>(q.trim() ? `alphafold?q=${encodeURIComponent(q.trim())}` : null);
  const [pdb, setPdb] = useState<string | null>(null);
  useEffect(() => {
    setPdb(null);
    if (!a) return;
    fetch(a.pdb_url).then((r) => (r.ok ? r.text() : null)).then(setPdb).catch(() => setPdb(null));
  }, [a]);
  const models = useMemo(() => (pdb ? [{ data: pdb, format: "pdb" as const, color: "plddt" }] : []), [pdb]);
  return (
    <>
      <ErrorBox error={err} />
      {busy && <p className="small">Fetching the AlphaFold model…</p>}
      {a && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.25rem" }}>{a.name} {a.gene && `(${a.gene})`}</h2>
          <Label kind="data">Predicted structure · AlphaFold DB {a.entry} v{a.version}</Label>
          <div className="metric-grid">
            <Metric label="UniProt" value={a.accession} />
            <Metric label="Organism" value={<i>{a.organism}</i>} />
            <Metric label="Residues" value={a.length} />
            <Metric label="Mean pLDDT" value={a.mean_plddt} hint="Computed by BioNexus: average of the per-residue confidence in the model file" />
          </div>
          {models.length > 0 ? <MolViewer models={models} label={`AlphaFold model of ${a.accession}, coloured by confidence`} /> : <p className="small">Loading the 3D model…</p>}
          <div className="row-wrap small" style={{ marginTop: 6 }}>
            {a.bands.map((b, i) => (
              <span key={b.band}><span style={{ display: "inline-block", width: 12, height: 12, background: PLDDT_COLORS[i], borderRadius: 3, verticalAlign: "middle" }} /> {b.band}: {b.residues} ({(b.fraction * 100).toFixed(1)}%)</span>
            ))}
          </div>
          <ChartCard title="Per-residue confidence (pLDDT)" file={`${a.accession}_plddt`}
            note="pLDDT read from the model file. Above 70 is generally reliable backbone; below 50 is often disordered."
            csv={["residue,plddt", ...a.plddt.map((p, i) => `${i + 1},${p}`)].join("\n")}>
            <LineChart x={a.plddt.map((_, i) => i + 1)} y={a.plddt} refLines={[{ y: 90, label: "90" }, { y: 70, label: "70" }, { y: 50, label: "50" }]}
              xLabel="Residue" yLabel="pLDDT" />
          </ChartCard>
          <details>
            <summary><b>Predicted aligned error (PAE)</b></summary>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.pae_image} alt={`Predicted aligned error map for ${a.accession}`} style={{ maxWidth: 360, width: "100%", marginTop: 8 }} />
            <p className="small">Dark green = confident relative position of two residues. Image from AlphaFold DB.</p>
          </details>
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <a className="btn btn-outline btn-sm" href={a.pdb_url} download>Download .pdb</a>
            <a className="btn btn-outline btn-sm" href={a.cif_url} download>Download .cif</a>
            <PymolButton spec={{ name: `AF_${a.accession}`, url: a.pdb_url, plddt: true }} />
            <button className="btn btn-outline btn-sm" onClick={() => open("interpro", a.accession)}>InterPro domains</button>
            <button className="btn btn-outline btn-sm" onClick={() => open("uniprot", a.accession)}>UniProt entry</button>
            <a className="btn btn-outline btn-sm" href={a.url} target="_blank" rel="noopener">Open on AlphaFold DB</a>
          </div>
          <p className="small">Model: Jumper et al. 2021, Nature; Varadi et al. 2024, NAR. Licence CC BY 4.0. A prediction, not an experimental structure.</p>
          <div style={{ marginTop: 8 }}>
            <AddToReport build={() => ({
              title: `AlphaFold model — ${a.name} (${a.accession})`, kind: "AlphaFold DB",
              computed: mdTable([["UniProt", a.accession], ["Model", `${a.entry} v${a.version}`], ["Residues", a.length], ["Mean pLDDT", a.mean_plddt],
                ...a.bands.map((b) => [b.band, `${b.residues} residues (${(b.fraction * 100).toFixed(1)}%)`] as [string, string])]),
              software: "AlphaFold Protein Structure Database; pLDDT summary computed by BioNexus", ai_text: "", ai_model: "", sources: [a.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- InterPro ---------------- */
type IprEntry = { accession: string; name: string; type: string; locations: number[][]; members?: string[]; go: { id: string; name: string; aspect: string }[];
  signature?: string; signature_name?: string; library?: string; evalue?: number | null };
const TYPE_COLORS: Record<string, string> = { family: "#B03A2E", domain: "#1597a3", homologous_superfamily: "#6C3483", repeat: "#D68910",
  conserved_site: "#2E8B57", active_site: "#C0392B", binding_site: "#1F618D", ptm: "#7F8C8D", "": "#95A5A6" };

function DomainMap({ length, entries }: { length: number; entries: IprEntry[] }) {
  const W = 640, L = 12, R = 12, rowH = 18, top = 26;
  const sx = (p: number) => L + ((p - 1) / Math.max(1, length - 1)) * (W - L - R);
  const ticks = Array.from({ length: 6 }, (_, i) => Math.round(1 + (i * (length - 1)) / 5));
  const H = top + entries.length * rowH + 8;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Domain map" style={{ fontFamily: "inherit" }}>
      <line x1={sx(1)} x2={sx(length)} y1={14} y2={14} stroke="#333" strokeWidth={3} />
      {ticks.map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={10} y2={18} stroke="#333" /><text x={sx(t)} y={8} fontSize={8} textAnchor="middle">{t}</text></g>)}
      {entries.map((e, i) => (
        <g key={`${e.accession || e.signature}-${i}`}>
          {e.locations.map(([s, en], j) => (
            <rect key={j} x={sx(s)} y={top + i * rowH} width={Math.max(2, sx(en) - sx(s))} height={12} rx={3} fill={TYPE_COLORS[e.type] || TYPE_COLORS[""]}>
              <title>{`${e.accession || e.signature} ${e.name || e.signature_name}: ${s}–${en}`}</title>
            </rect>
          ))}
          {(() => {
            const label = (e.name || e.signature_name || e.signature || "").slice(0, 48);
            const end = sx(Math.max(...e.locations.map((l) => l[1]), 1)), start = sx(Math.min(...e.locations.map((l) => l[0]), length));
            const need = label.length * 4.6 + 6;
            const y = top + i * rowH + 10;
            if (end + need < W) return <text x={end + 4} y={y} fontSize={9} fill="#222">{label}</text>;
            if (start - need > 0) return <text x={start - 4} y={y} fontSize={9} fill="#222" textAnchor="end">{label}</text>;
            return <text x={start + 4} y={y} fontSize={9} fill="#fff" fontWeight={600}>{label}</text>;
          })()}
        </g>
      ))}
    </svg>
  );
}

function IprTable({ entries }: { entries: IprEntry[] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="data-table"><thead><tr><th>Entry</th><th>Name</th><th>Type</th><th>Position</th><th>Signature</th></tr></thead>
        <tbody>{entries.map((e, i) => (
          <tr key={i}><td>{e.accession ? ext(`https://www.ebi.ac.uk/interpro/entry/InterPro/${e.accession}/`, e.accession) : "—"}</td><td>{e.name || e.signature_name}</td>
            <td><span style={{ color: TYPE_COLORS[e.type] || "inherit", fontWeight: 600 }}>{(e.type || "unintegrated").replace(/_/g, " ")}</span></td>
            <td>{e.locations.map(([s, en]) => `${s}–${en}`).join(", ")}</td>
            <td className="small">{e.signature ? `${e.library} ${e.signature}${e.evalue != null ? ` (E=${e.evalue.toExponential(1)})` : ""}` : (e.members || []).slice(0, 3).join(", ")}</td></tr>
        ))}</tbody></table>
    </div>
  );
}

type IprLookup = { accession: string; name: string; organism: string; length: number; entries: IprEntry[]; url: string };
type IprScan = { job: string; length: number; matches: IprEntry[]; status: "done" };

export function InterProView({ q, open }: { q: string; open: Open }) {
  const [mode, setMode] = useState<"lookup" | "scan">("lookup");
  const { data: d, busy, err } = useLookup<IprLookup>(mode === "lookup" && q.trim() ? `interpro?q=${encodeURIComponent(q.trim())}` : null);
  const [seq, setSeq] = useState("");
  const [scan, setScan] = useState<IprScan | null>(null);
  const [scanErr, setScanErr] = useState<Error | null>(null);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const runScan = async () => {
    setScan(null); setScanErr(null); setRunning(true);
    try {
      const { job } = await api<{ job: string }>("interproscan", { json: { sequence: seq } });
      const poll = async () => {
        try {
          const r = await api<IprScan | { status: "running" }>(`interproscan/${job}`);
          if (r.status === "done") { setScan(r as IprScan); setRunning(false); } else timer.current = setTimeout(poll, 8000);
        } catch (e) { setScanErr(e as Error); setRunning(false); }
      };
      timer.current = setTimeout(poll, 10000);
    } catch (e) { setScanErr(e as Error); setRunning(false); }
  };
  const goTerms = (entries: IprEntry[]) => Array.from(new Map(entries.flatMap((e) => e.go).map((g) => [g.id, g])).values());

  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <button className={`btn btn-sm ${mode === "lookup" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("lookup")}>Look up a UniProt protein</button>
        <button className={`btn btn-sm ${mode === "scan" ? "btn-primary" : "btn-outline"}`} onClick={() => setMode("scan")}>Scan my own sequence (InterProScan)</button>
      </div>
      {mode === "lookup" && (
        <>
          <ErrorBox error={err} />
          {busy && <p className="small">Fetching InterPro annotations…</p>}
          {d && (
            <div className="panel" style={{ marginTop: 12 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.2rem" }}>{d.name} ({d.accession})</h2>
              <Label kind="data">Database · InterPro</Label>
              <p className="small"><i>{d.organism}</i> · {d.length} aa · {d.entries.length} InterPro entries</p>
              <DomainMap length={d.length} entries={d.entries} />
              <IprTable entries={d.entries} />
              {goTerms(d.entries).length > 0 && <p className="small"><b>GO terms from InterPro2GO:</b> {goTerms(d.entries).map((g) => g.name).join("; ")}</p>}
              <div className="row-wrap" style={{ marginTop: 10 }}>
                <button className="btn btn-outline btn-sm" onClick={() => open("alphafold", d.accession)}>AlphaFold model</button>
                <button className="btn btn-outline btn-sm" onClick={() => open("uniprot", d.accession)}>UniProt entry</button>
                <a className="btn btn-outline btn-sm" href={d.url} target="_blank" rel="noopener">Open on InterPro</a>
              </div>
              <div style={{ marginTop: 10 }}>
                <AddToReport build={() => ({
                  title: `InterPro — ${d.name} (${d.accession})`, kind: "InterPro domains",
                  computed: mdTable(d.entries.map((e) => [`${e.accession} (${e.type.replace(/_/g, " ")})`, `${e.name}: ${e.locations.map(([s, en]) => `${s}–${en}`).join(", ")}`] as [string, string])),
                  software: "InterPro REST API (EMBL-EBI)", ai_text: "", ai_model: "", sources: [d.url],
                })} />
              </div>
            </div>
          )}
        </>
      )}
      {mode === "scan" && (
        <div className="panel" style={{ marginTop: 12 }}>
          <p className="small" style={{ marginTop: 0 }}>Paste a protein sequence (FASTA or plain). InterProScan runs at EMBL-EBI: usually a few minutes, longer when their queue is busy. Keep this page open.</p>
          <textarea className="input" rows={6} style={{ width: "100%", fontFamily: "monospace" }} value={seq} onChange={(e) => setSeq(e.target.value)}
            placeholder={">my_protein\nMEEPQSDPSVEPPLSQETFSDLWKLLPENNVLSPLPSQAMDDLMLSPDDIEQWFTEDPGP..."} />
          <div className="row-wrap" style={{ marginTop: 8 }}>
            <button className="btn btn-primary" disabled={running || seq.trim().length < 10} onClick={runScan}>{running ? "Scanning…" : "Run InterProScan"}</button>
            <button className="btn btn-outline" type="button" onClick={() => setSeq(">sp|P69905|HBA_HUMAN Hemoglobin subunit alpha\nMVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR")}>Example</button>
          </div>
          <ErrorBox error={scanErr} />
          {running && <p className="small">Job submitted to EMBL-EBI. Checking every few seconds…</p>}
          {scan && (
            <>
              <Label kind="computed">Computed · InterProScan 5 (EMBL-EBI)</Label>
              <p className="small">{scan.length} aa · {scan.matches.length} signature matches · job {scan.job}</p>
              {scan.matches.length > 0 ? <><DomainMap length={scan.length} entries={scan.matches} /><IprTable entries={scan.matches} /></> : <p className="small">No signatures matched.</p>}
              {goTerms(scan.matches).length > 0 && <p className="small"><b>Predicted GO terms:</b> {goTerms(scan.matches).map((g) => g.name).join("; ")}</p>}
              <AddToReport build={() => ({
                title: `InterProScan — ${scan.length} aa query`, kind: "InterProScan",
                computed: mdTable(scan.matches.map((m) => [`${m.library} ${m.signature}`, `${m.accession || "unintegrated"} ${m.name || m.signature_name}: ${m.locations.map(([s, en]) => `${s}–${en}`).join(", ")}`] as [string, string])),
                software: "InterProScan 5 via EMBL-EBI Job Dispatcher", ai_text: "", ai_model: "", sources: [`https://www.ebi.ac.uk/Tools/services/web/toolresult.ebi?jobId=${scan.job}`],
              })} />
            </>
          )}
        </div>
      )}
    </>
  );
}

/* ---------------- Reactome ---------------- */
type RHit = { id: string; name: string; species: string; summary: string };
type RSearch = { mode: "id" | "gene" | "text"; gene?: string; accession?: string; results: RHit[] };
type RPath = { id: string; name: string; species: string; summary: string; has_diagram: boolean; is_disease: boolean;
  subpathways: { id: string; name: string; type: string }[]; genes: string[]; chemicals: string[];
  references: { title: string; journal: string; year: number; pmid: number }[]; diagram_png: string; url: string };

export function ReactomeView({ q }: { q: string }) {
  const [species, setSpecies] = useState("Homo sapiens");
  const search = useLookup<RSearch>(q.trim() ? `reactome/search?q=${encodeURIComponent(q.trim())}&species=${encodeURIComponent(species)}` : null);
  const [pid, setPid] = useState<string | null>(null);
  const path = useLookup<RPath>(pid ? `reactome/${pid}` : null);
  useEffect(() => {
    const r = search.data;
    setPid(r && r.results.length && (r.mode === "id" || r.results.length === 1) ? r.results[0].id : null);
  }, [search.data]);
  const p = path.data;
  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <label className="small">Species{" "}
          <select value={species} onChange={(e) => setSpecies(e.target.value)}>
            {["Homo sapiens", "Mus musculus", "Rattus norvegicus", "Danio rerio", "Gallus gallus", "Drosophila melanogaster", "Saccharomyces cerevisiae"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <ErrorBox error={search.err || path.err} />
      {(search.busy || path.busy) && <p className="small">Loading from Reactome…</p>}
      {search.data && !p && !path.busy && (
        <div className="panel" style={{ marginTop: 12 }}>
          {search.data.mode === "gene" && <p className="small" style={{ marginTop: 0 }}><b>{search.data.gene}</b> ({search.data.accession}) takes part in {search.data.results.length} Reactome pathways:</p>}
          {search.data.results.length === 0 ? <p className="small">No Reactome pathways match.</p> : (
            <div style={{ display: "grid", gap: 6 }}>
              {search.data.results.map((r) => (
                <button key={r.id} className="result-row" onClick={() => setPid(r.id)}>
                  <b>{r.name}</b> <span className="small">· {r.id}</span>{r.summary && <div className="small">{r.summary}…</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {p && (
        <div className="panel" style={{ marginTop: 12 }}>
          {search.data && search.data.results.length > 1 && <button className="btn btn-outline btn-sm" onClick={() => setPid(null)}>← Back to results</button>}
          <h2 style={{ margin: "10px 0 4px", fontSize: "1.25rem" }}>{p.name}</h2>
          <Label kind="data">Database · Reactome {p.id}</Label>
          <div className="metric-grid">
            <Metric label="Species" value={<i>{p.species}</i>} />
            <Metric label="Genes / proteins" value={p.genes.length} />
            <Metric label="Small molecules" value={p.chemicals.length} />
            <Metric label="Sub-pathways & reactions" value={p.subpathways.length} />
          </div>
          {p.summary && <p className="small">{p.summary}</p>}
          {p.has_diagram && (
            <details open>
              <summary><b>Pathway diagram</b></summary>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.diagram_png} alt={`Reactome diagram of ${p.name}`} loading="lazy" style={{ width: "100%", border: "1px solid var(--line)", borderRadius: 10, marginTop: 8, background: "#fff" }} />
            </details>
          )}
          {p.subpathways.length > 0 && (
            <details>
              <summary><b>Contains ({p.subpathways.length})</b></summary>
              <div style={{ display: "grid", gap: 4, marginTop: 6 }}>
                {p.subpathways.map((s) => (
                  <button key={s.id} className="result-row" onClick={() => setPid(s.id)}>{s.name} <span className="small">· {s.type === "Pathway" ? "pathway" : "reaction"} · {s.id}</span></button>
                ))}
              </div>
            </details>
          )}
          <details>
            <summary><b>Genes and proteins ({p.genes.length})</b></summary>
            <p className="small" style={{ wordBreak: "break-word" }}>{p.genes.join(", ")}</p>
          </details>
          {p.references.length > 0 && (
            <details>
              <summary><b>Literature ({p.references.length})</b></summary>
              {p.references.map((r, i) => (
                <p key={i} className="small">{r.title} <i>{r.journal}</i> ({r.year}){r.pmid && <> · {ext(`https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`, "PubMed")}</>}</p>
              ))}
            </details>
          )}
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <button className="btn btn-outline btn-sm" onClick={() => navigator.clipboard?.writeText(p.genes.join("\n"))}>Copy gene list</button>
            <a className="btn btn-outline btn-sm" href={p.diagram_png} target="_blank" rel="noopener">Diagram (PNG)</a>
            <a className="btn btn-outline btn-sm" href={p.url} target="_blank" rel="noopener">Open in Reactome Pathway Browser</a>
          </div>
          <div style={{ marginTop: 10 }}>
            <AddToReport build={() => ({
              title: `Reactome — ${p.name} (${p.id})`, kind: "Reactome pathway",
              computed: mdTable([["Pathway", `${p.name} (${p.id})`], ["Species", p.species], ["Genes/proteins", p.genes.length], ["Small molecules", p.chemicals.length]]) +
                (p.summary ? `\n\n**Summary (Reactome).** ${p.summary}` : ""),
              software: "Reactome Content Service", ai_text: "", ai_model: "", sources: [p.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- IEDB ---------------- */
type Epitope = { id: number; sequence: string; type: string; start: number | null; end: number | null; positive: boolean; tcell: boolean; bcell: boolean;
  elution: boolean; mhc: string[]; mhc_class: string[]; hosts: string[]; diseases: string[]; references: number };
type IedbRes = { accession: string; name: string; organism: string; length: number; total: number; shown: number; epitopes: Epitope[];
  coverage_tcell: number[]; coverage_bcell: number[]; url: string };

export function IedbView({ q, open }: { q: string; open: Open }) {
  const [kind, setKind] = useState<"all" | "tcell" | "bcell">("all");
  const { data: d, busy, err } = useLookup<IedbRes>(q.trim() ? `iedb?q=${encodeURIComponent(q.trim())}&kind=${kind}` : null);
  const [only, setOnly] = useState(true);
  const rows = d ? d.epitopes.filter((e) => !only || e.positive) : [];
  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        {(["all", "tcell", "bcell"] as const).map((k) => (
          <button key={k} className={`btn btn-sm ${kind === k ? "btn-primary" : "btn-outline"}`} onClick={() => setKind(k)}>
            {k === "all" ? "All epitopes" : k === "tcell" ? "T-cell" : "B-cell"}
          </button>
        ))}
        <label className="small"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Positive assays only</label>
      </div>
      <ErrorBox error={err} />
      {busy && <p className="small">Searching the Immune Epitope Database…</p>}
      {d && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.2rem" }}>{d.name} ({d.accession})</h2>
          <Label kind="data">Database · Immune Epitope Database (IEDB)</Label>
          <div className="metric-grid">
            <Metric label="Organism" value={<i>{d.organism}</i>} />
            <Metric label="Antigen length" value={`${d.length} aa`} />
            <Metric label="Epitope records" value={d.total.toLocaleString()} />
            <Metric label="Loaded here" value={d.shown.toLocaleString()} hint="The map and table use the records loaded here" />
          </div>
          {d.length > 0 && (
            <ChartCard kind="computed" title="Where tested epitopes fall on the antigen" file={`${d.accession}_epitope_map`}
              note={`Number of positive epitope records covering each residue (computed by BioNexus from ${d.shown.toLocaleString()} IEDB records). Peaks = immunodominant regions.`}
              csv={["residue,tcell,bcell", ...d.coverage_tcell.map((t, i) => `${i + 1},${t},${d.coverage_bcell[i]}`)].join("\n")}>
              <LineChart x={d.coverage_tcell.map((_, i) => i + 1)} y={kind === "bcell" ? d.coverage_bcell : kind === "tcell" ? d.coverage_tcell : d.coverage_tcell.map((t, i) => t + d.coverage_bcell[i])}
                xLabel="Residue" yLabel="Epitope records" color={kind === "bcell" ? "#6C3483" : "var(--teal)"} />
            </ChartCard>
          )}
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="data-table"><thead><tr><th>Epitope</th><th>Position</th><th>Assays</th><th>MHC restriction</th><th>References</th></tr></thead>
              <tbody>{rows.slice(0, 60).map((e) => (
                <tr key={e.id}><td>{ext(`https://www.iedb.org/epitope/${e.id}`, e.sequence || e.type)}</td><td>{e.start ? `${e.start}–${e.end}` : "—"}</td>
                  <td className="small">{[e.tcell && "T cell", e.bcell && "B cell", e.elution && "MHC ligand"].filter(Boolean).join(", ")}{!e.positive && " (negative)"}</td>
                  <td className="small">{e.mhc.slice(0, 4).join(", ")}{e.mhc.length > 4 ? " …" : ""}{!e.mhc.length && "—"}</td><td>{e.references}</td></tr>
              ))}</tbody></table>
          </div>
          <p className="small">{rows.length > 60 ? `Showing 60 of ${rows.length}, most-cited first. ` : ""}Records are experimental results curated by the IEDB, not predictions.</p>
          <div className="panel" style={{ background: "var(--mint-soft, #eef8f6)" }}>
            <p className="small" style={{ margin: 0 }}>
              <b>Predict new epitopes:</b> IEDB&apos;s prediction tools (MHC-I/II binding with NetMHCpan, B-cell BepiPred) are free for academic and non-profit use;
              companies need a licence from the IEDB. Run them on the IEDB site:{" "}
              {ext("https://nextgen-tools.iedb.org/", "IEDB Next-Generation Tools")} · {ext("https://tools.iedb.org/mhci/", "MHC-I binding")} · {ext("https://tools.iedb.org/bcell/", "B-cell epitopes")}.
            </p>
          </div>
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <button className="btn btn-outline btn-sm" onClick={() => open("uniprot", d.accession)}>UniProt entry</button>
            <button className="btn btn-outline btn-sm" onClick={() => open("alphafold", d.accession)}>AlphaFold model</button>
            <a className="btn btn-outline btn-sm" href={d.url} target="_blank" rel="noopener">Open on IEDB</a>
          </div>
          <div style={{ marginTop: 10 }}>
            <AddToReport build={() => ({
              title: `IEDB epitopes — ${d.name} (${d.accession})`, kind: "IEDB epitopes",
              computed: mdTable([["Antigen", `${d.name} (${d.accession})`], ["Epitope records in IEDB", d.total], ...rows.slice(0, 12).map((e) =>
                [e.sequence, `${e.start}–${e.end} · ${[e.tcell && "T cell", e.bcell && "B cell"].filter(Boolean).join("/")} · ${e.mhc.slice(0, 3).join(", ")}`] as [string, string])]),
              software: "Immune Epitope Database query API; coverage computed by BioNexus", ai_text: "", ai_model: "", sources: [d.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}
