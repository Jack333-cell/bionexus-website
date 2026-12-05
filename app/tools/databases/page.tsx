"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ErrorBox, Metric } from "../components";
import { api, mdTable } from "../lib";
import MolViewer from "../MolViewer";
import { AlphaFoldView, EnsemblView, IedbView, InterProView, ReactomeView } from "./Stage2";
import { PymolButton } from "../Handoff";

type Tab = "uniprot" | "pdb" | "alphafold" | "interpro" | "ensembl" | "clinvar" | "reactome" | "iedb" | "pubchem";
const TABS: { id: Tab; label: string; hint: string; example: string }[] = [
  { id: "uniprot", label: "UniProt", hint: "Protein name, gene or accession — e.g. insulin, TP53, P04637", example: "TP53" },
  { id: "pdb", label: "PDB", hint: "PDB ID or keyword — e.g. 4INS, hemoglobin, spike protein", example: "4INS" },
  { id: "alphafold", label: "AlphaFold", hint: "UniProt accession or gene — e.g. P04637, TP53, Q9BYF1", example: "P04637" },
  { id: "interpro", label: "InterPro", hint: "UniProt accession or gene — e.g. P04637, EGFR (or scan your own sequence)", example: "EGFR" },
  { id: "ensembl", label: "Ensembl", hint: "Gene (BRCA1, ENSG00000012048) or variant (rs334, 11:5227002:T:A)", example: "BRCA1" },
  { id: "clinvar", label: "ClinVar", hint: "Gene, variant, rsID or condition — e.g. BRCA1, rs80357906, sickle cell", example: "BRCA1" },
  { id: "reactome", label: "Reactome", hint: "Pathway topic, gene or ID — e.g. apoptosis, TP53, R-HSA-109581", example: "apoptosis" },
  { id: "iedb", label: "IEDB epitopes", hint: "Antigen UniProt accession or name — e.g. P0DTC2 (SARS-CoV-2 spike), P03452", example: "P0DTC2" },
  { id: "pubchem", label: "PubChem", hint: "Compound name, CID or SMILES — e.g. aspirin, 2244, metformin", example: "metformin" },
];

/* ---------------- UniProt ---------------- */
type UBrief = { accession: string; id: string; name: string; gene: string; organism: string; length: number; reviewed: boolean };
type UDetail = UBrief & {
  mass_da: number; sequence: string; annotation_score: number; comments: Record<string, string[]>;
  diseases: { name: string; acronym: string; description: string; mim: string }[];
  features: { type: string; description: string; start: number; end: number }[];
  go: Record<string, { id: string; term: string }[]>; pdb: { id: string; method: string; resolution: string; chains: string }[];
  kegg: string[]; reactome: { id: string; name: string }[]; url: string;
};

function UniProtView({ q, open }: { q: string; open: (t: Tab, q: string) => void }) {
  const [organism, setOrganism] = useState("");
  const [list, setList] = useState<UBrief[] | null>(null);
  const [entry, setEntry] = useState<UDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  const load = useCallback(async (acc: string) => {
    setBusy(true); setErr(null);
    try { setEntry(await api<UDetail>(`uniprot/${encodeURIComponent(acc)}`)); } catch (e) { setErr(e as Error); }
    setBusy(false);
  }, []);

  const search = useCallback(async () => {
    if (!q.trim()) return;
    setBusy(true); setErr(null); setEntry(null);
    try {
      const r = await api<{ results: UBrief[] }>(`uniprot/search?q=${encodeURIComponent(q)}&organism=${encodeURIComponent(organism)}`);
      setList(r.results);
      if (r.results.length === 1) await load(r.results[0].accession);
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  }, [q, organism, load]);

  useEffect(() => { search(); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const featureCounts = useMemo(() => {
    const m: Record<string, number> = {};
    entry?.features.forEach((f) => { m[f.type] = (m[f.type] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [entry]);

  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <input className="input" style={{ maxWidth: 220 }} placeholder="Organism (optional), e.g. human or 9606"
          value={organism} onChange={(e) => setOrganism(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
        <span className="small">Reviewed (Swiss-Prot) entries only</span>
      </div>
      <ErrorBox error={err} />
      {busy && <p className="small">Searching UniProt…</p>}
      {list && !entry && (
        <div className="panel" style={{ marginTop: 12 }}>
          {list.length === 0 ? <p className="small">No reviewed UniProt entries match.</p> : (
            <div style={{ display: "grid", gap: 6 }}>
              {list.map((r) => (
                <button key={r.accession} className="result-row" onClick={() => load(r.accession)}>
                  <b>{r.accession}</b> · {r.name} {r.gene && <>({r.gene})</>}
                  <span className="small"> — <i>{r.organism}</i> · {r.length} aa</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {entry && (
        <div className="panel" style={{ marginTop: 12 }}>
          {list && list.length > 1 && <button className="btn btn-outline btn-sm" onClick={() => setEntry(null)}>← Back to results</button>}
          <h2 style={{ margin: "10px 0 4px", fontSize: "1.25rem" }}>{entry.name}</h2>
          <Label kind="data">Database · UniProtKB{entry.reviewed ? "/Swiss-Prot" : ""}</Label>
          <div className="metric-grid">
            <Metric label="Accession" value={entry.accession} />
            <Metric label="Gene" value={entry.gene || "—"} />
            <Metric label="Organism" value={<i>{entry.organism}</i>} />
            <Metric label="Length / mass" value={`${entry.length} aa · ${(entry.mass_da / 1000).toFixed(2)} kDa`} />
          </div>
          {Object.entries(entry.comments).map(([k, v]) => (
            <details key={k} open={k === "Function"}>
              <summary><b>{k}</b></summary>
              {v.map((t, i) => <p key={i} className="small">{t}</p>)}
            </details>
          ))}
          {entry.diseases.length > 0 && (
            <details>
              <summary><b>Disease associations ({entry.diseases.length})</b></summary>
              {entry.diseases.map((d) => (
                <p key={d.name} className="small"><b>{d.name}</b>{d.acronym && ` (${d.acronym})`}{d.mim && <> · <a href={`https://omim.org/entry/${d.mim}`} target="_blank" rel="noopener">OMIM {d.mim}</a></>}<br />{d.description}</p>
              ))}
            </details>
          )}
          <details>
            <summary><b>Sequence features ({entry.features.length})</b></summary>
            <p className="small">{featureCounts.map(([t, n]) => `${t}: ${n}`).join(" · ")}</p>
            <table className="data-table"><thead><tr><th>Type</th><th>Position</th><th>Description</th></tr></thead>
              <tbody>{entry.features.filter((f) => !["Chain", "Natural variant", "Mutagenesis", "Sequence conflict"].includes(f.type)).slice(0, 60).map((f, i) => (
                <tr key={i}><td>{f.type}</td><td>{f.start === f.end ? f.start : `${f.start}–${f.end}`}</td><td>{f.description}</td></tr>
              ))}</tbody></table>
          </details>
          <details>
            <summary><b>Gene Ontology ({Object.values(entry.go).reduce((a, b) => a + b.length, 0)} terms)</b></summary>
            {Object.entries(entry.go).map(([asp, terms]) => terms.length > 0 && (
              <p key={asp} className="small"><b>{asp}:</b> {terms.slice(0, 25).map((t) => t.term).join("; ")}{terms.length > 25 ? " …" : ""}</p>
            ))}
          </details>
          {(entry.reactome.length > 0 || entry.kegg.length > 0) && (
            <details>
              <summary><b>Pathways</b></summary>
              <p className="small">
                {entry.reactome.slice(0, 15).map((r) => (
                  <span key={r.id}><a href={`https://reactome.org/content/detail/${r.id}`} target="_blank" rel="noopener">{r.name}</a>; </span>
                ))}
              </p>
              {entry.kegg.map((k) => <p key={k} className="small"><a href={`https://www.kegg.jp/entry/${k}`} target="_blank" rel="noopener">KEGG gene {k}</a> (opens KEGG)</p>)}
            </details>
          )}
          {entry.pdb.length > 0 && (
            <details>
              <summary><b>3D structures in the PDB ({entry.pdb.length})</b></summary>
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {entry.pdb.slice(0, 30).map((p) => (
                  <button key={p.id} className="btn btn-outline btn-sm" onClick={() => open("pdb", p.id)} title={`${p.method} ${p.resolution}`}>{p.id}</button>
                ))}
              </div>
            </details>
          )}
          <div className="row-wrap" style={{ marginTop: 12 }}>
            <a className="btn btn-outline btn-sm" href={`/tools/protein?seq=${encodeURIComponent(entry.sequence)}`}>Analyse protein</a>
            <a className="btn btn-outline btn-sm" href={`/tools/blast?program=blastp&seq=${encodeURIComponent(`>${entry.accession} ${entry.name}\n${entry.sequence}`)}`}>BLAST it</a>
            {entry.gene && <button className="btn btn-outline btn-sm" onClick={() => open("clinvar", entry.gene)}>ClinVar variants in {entry.gene}</button>}
            <a className="btn btn-outline btn-sm" href={entry.url} target="_blank" rel="noopener">Open on UniProt</a>
          </div>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `UniProt — ${entry.name} (${entry.accession})`, kind: "UniProt entry",
              computed: mdTable([["Accession", entry.accession], ["Gene", entry.gene], ["Organism", entry.organism], ["Length (aa)", entry.length], ["Mass (Da)", entry.mass_da]]) +
                (entry.comments.Function ? `\n\n**Function (UniProt).** ${entry.comments.Function[0]}` : ""),
              software: "UniProtKB REST API", ai_text: "", ai_model: "", sources: [entry.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- PDB ---------------- */
type PBrief = { id: string; title: string; method: string; resolution: number | null; released: string };
type PDetail = PBrief & {
  molecular_weight_kda: number; atoms: number; url: string; structure_url: string; pdb_format_url: string;
  citation: { title: string; journal: string; year: number; pmid: number; doi: string; authors: string[] };
  entities: { description: string; type: string; chains: string; length: number; organism: string; uniprot: string[] }[];
  ligands: { id: string; name: string; formula: string }[];
};

function PdbView({ q, open }: { q: string; open: (t: Tab, q: string) => void }) {
  const [list, setList] = useState<PBrief[] | null>(null);
  const [entry, setEntry] = useState<PDetail | null>(null);
  const [cif, setCif] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  const load = useCallback(async (id: string) => {
    setBusy(true); setErr(null); setCif(null);
    try {
      const d = await api<PDetail>(`pdb/${encodeURIComponent(id)}`);
      setEntry(d);
      const r = await fetch(d.structure_url);
      if (r.ok) setCif(await r.text());
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  }, []);

  useEffect(() => {
    if (!q.trim()) return;
    (async () => {
      setBusy(true); setErr(null); setEntry(null); setList(null);
      try {
        const r = await api<{ results: PBrief[] }>(`pdb/search?q=${encodeURIComponent(q)}`);
        setList(r.results);
        if (r.results.length === 1) await load(r.results[0].id);
      } catch (e) { setErr(e as Error); }
      setBusy(false);
    })();
  }, [q, load]);

  const models = useMemo(() => (cif ? [{ data: cif, format: "cif" as const }] : []), [cif]);

  return (
    <>
      <ErrorBox error={err} />
      {busy && <p className="small">Loading from the PDB…</p>}
      {list && !entry && (
        <div className="panel" style={{ marginTop: 12 }}>
          {list.length === 0 ? <p className="small">No PDB entries match.</p> : (
            <div style={{ display: "grid", gap: 6 }}>
              {list.map((r) => (
                <button key={r.id} className="result-row" onClick={() => load(r.id)}>
                  <b>{r.id}</b> · {r.title.toLowerCase()}
                  <span className="small"> — {r.method}{r.resolution ? `, ${r.resolution} Å` : ""} · {r.released}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {entry && (
        <div className="panel" style={{ marginTop: 12 }}>
          {list && list.length > 1 && <button className="btn btn-outline btn-sm" onClick={() => setEntry(null)}>← Back to results</button>}
          <h2 style={{ margin: "10px 0 4px", fontSize: "1.2rem" }}>{entry.id} · {entry.title.toLowerCase()}</h2>
          <Label kind="data">Database · RCSB Protein Data Bank</Label>
          <div className="metric-grid">
            <Metric label="Method" value={entry.method} />
            <Metric label="Resolution" value={entry.resolution ? `${entry.resolution} Å` : "—"} />
            <Metric label="Mass" value={entry.molecular_weight_kda ? `${entry.molecular_weight_kda.toFixed(1)} kDa` : "—"} />
            <Metric label="Released" value={entry.released} />
          </div>
          {models.length > 0 ? <MolViewer models={models} label={`3D structure of ${entry.id}`} /> : <p className="small">Loading 3D coordinates…</p>}
          <h3 style={{ fontSize: "1rem", marginBottom: 4 }}>Molecules</h3>
          <table className="data-table"><thead><tr><th>Molecule</th><th>Chains</th><th>Length</th><th>Organism</th><th>UniProt</th></tr></thead>
            <tbody>{entry.entities.map((e, i) => (
              <tr key={i}><td>{e.description}</td><td>{e.chains}</td><td>{e.length}</td><td><i>{e.organism}</i></td>
                <td>{e.uniprot.map((u) => <button key={u} className="link-btn" onClick={() => open("uniprot", u)}>{u}</button>)}</td></tr>
            ))}</tbody></table>
          {entry.ligands.length > 0 && (
            <p className="small"><b>Ligands:</b> {entry.ligands.map((l) => (
              <span key={l.id}><a href={`https://www.rcsb.org/ligand/${l.id}`} target="_blank" rel="noopener">{l.id}</a> {l.name.toLowerCase()} ({l.formula}); </span>
            ))}</p>
          )}
          {entry.citation?.title && (
            <p className="small"><b>Paper:</b> {entry.citation.title} {entry.citation.journal} ({entry.citation.year})
              {entry.citation.pmid && <> · <a href={`https://pubmed.ncbi.nlm.nih.gov/${entry.citation.pmid}/`} target="_blank" rel="noopener">PubMed</a></>}</p>
          )}
          <div className="row-wrap">
            <a className="btn btn-outline btn-sm" href={entry.pdb_format_url} download>Download .pdb</a>
            <a className="btn btn-outline btn-sm" href={entry.structure_url} download>Download .cif</a>
            <a className="btn btn-outline btn-sm" href={`/tools/docking?pdb=${entry.id}`}>Dock a ligand</a>
            <PymolButton spec={{ name: entry.id, fetch: entry.id }} />
            <a className="btn btn-outline btn-sm" href={entry.url} target="_blank" rel="noopener">Open on RCSB</a>
          </div>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `PDB ${entry.id} — ${entry.title.toLowerCase()}`, kind: "PDB structure",
              computed: mdTable([["PDB ID", entry.id], ["Method", entry.method], ["Resolution (Å)", entry.resolution ?? "—"], ["Released", entry.released],
                ...entry.entities.map((e) => [`Chain ${e.chains}`, `${e.description} (${e.length} residues)`] as [string, string])]),
              software: "RCSB PDB Data API", ai_text: "", ai_model: "", sources: [entry.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- ClinVar ---------------- */
type Variant = { uid: string; accession: string; title: string; classification: string; review_status: string; last_evaluated: string;
  conditions: string[]; genes: string[]; consequence: string[]; protein_change: string; location: string; type: string; url: string };
const SIG_COLORS: Record<string, string> = { pathogenic: "#C0392B", "likely pathogenic": "#E67E22", "uncertain significance": "#8a9a98",
  benign: "#2E8B57", "likely benign": "#5DAE7E" };

function ClinVarView({ q }: { q: string }) {
  const [sig, setSig] = useState("");
  const [res, setRes] = useState<{ count: number; variants: Variant[]; query: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  useEffect(() => {
    if (!q.trim()) return;
    (async () => {
      setBusy(true); setErr(null);
      try { setRes(await api(`clinvar?q=${encodeURIComponent(q)}&significance=${sig}`)); } catch (e) { setErr(e as Error); setRes(null); }
      setBusy(false);
    })();
  }, [q, sig]);
  return (
    <>
      <div className="row-wrap" style={{ marginTop: 8 }}>
        <label className="small">Clinical significance{" "}
          <select value={sig} onChange={(e) => setSig(e.target.value)}>
            <option value="">Any</option><option value="pathogenic">Pathogenic</option><option value="likely_pathogenic">Likely pathogenic</option>
            <option value="uncertain">Uncertain significance</option><option value="conflicting">Conflicting</option>
            <option value="likely_benign">Likely benign</option><option value="benign">Benign</option>
          </select>
        </label>
      </div>
      <ErrorBox error={err} />
      {busy && <p className="small">Searching ClinVar…</p>}
      {res && (
        <div className="panel" style={{ marginTop: 12 }}>
          <Label kind="data">Database · NCBI ClinVar</Label>
          <p className="small">{res.count.toLocaleString()} records match <code>{res.query}</code>{res.count > res.variants.length ? ` — showing the ${res.variants.length} most relevant` : ""}.</p>
          <div style={{ display: "grid", gap: 8 }}>
            {res.variants.map((v) => (
              <details key={v.uid} className="paper">
                <summary>
                  <b>{v.title}</b>
                  <div className="small">
                    <span style={{ color: SIG_COLORS[v.classification.toLowerCase()] || "inherit", fontWeight: 600 }}>{v.classification}</span>
                    {" · "}{v.review_status}{v.protein_change && ` · ${v.protein_change.split(",")[0]}`}
                  </div>
                </summary>
                <p className="small">
                  <b>Condition(s):</b> {v.conditions.join("; ") || "—"}<br />
                  <b>Type:</b> {v.type} · <b>Consequence:</b> {v.consequence.join(", ") || "—"}<br />
                  <b>Location (GRCh38):</b> {v.location || "—"} · <b>Last evaluated:</b> {v.last_evaluated || "—"}<br />
                  <a href={v.url} target="_blank" rel="noopener">{v.accession} on ClinVar</a>
                </p>
              </details>
            ))}
          </div>
          <p className="small" style={{ marginBottom: 0 }}>ClinVar records submitters&apos; interpretations. Not for clinical decisions without a qualified professional.</p>
        </div>
      )}
    </>
  );
}

/* ---------------- PubChem ---------------- */
type Compound = { cid: number; title: string; properties: Record<string, string | number>; synonyms: string[]; description: string;
  description_source: string; lipinski: Record<string, boolean>; lipinski_violations: number; sdf3d_url: string | null; image_url: string; url: string };

function PubChemView({ q }: { q: string }) {
  const [c, setC] = useState<Compound | null>(null);
  const [sdf, setSdf] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  useEffect(() => {
    if (!q.trim()) return;
    (async () => {
      setBusy(true); setErr(null); setSdf(null);
      try {
        const d = await api<Compound>(`pubchem?q=${encodeURIComponent(q)}`);
        setC(d);
        if (d.sdf3d_url) { const r = await fetch(d.sdf3d_url); if (r.ok) setSdf(await r.text()); }
      } catch (e) { setErr(e as Error); setC(null); }
      setBusy(false);
    })();
  }, [q]);
  const models = useMemo(() => (sdf ? [{ data: sdf, format: "sdf" as const, style: "stick" as const }] : []), [sdf]);
  const p = c?.properties || {};
  return (
    <>
      <ErrorBox error={err} />
      {busy && <p className="small">Searching PubChem…</p>}
      {c && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.25rem", textTransform: "capitalize" }}>{c.title}</h2>
          <Label kind="data">Database · PubChem CID {c.cid}</Label>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start", marginTop: 8 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.image_url} alt={`2D structure of ${c.title}`} width={150} height={150} style={{ border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <p className="small" style={{ margin: 0 }}><b>{String(p.MolecularFormula)}</b> · {String(p.IUPACName || "")}</p>
              <p className="small" style={{ wordBreak: "break-all" }}><b>SMILES:</b> {String(p.SMILES || "")}</p>
              <p className="small"><b>InChIKey:</b> {String(p.InChIKey || "")}</p>
            </div>
          </div>
          <div className="metric-grid">
            <Metric label="Molecular weight" value={`${p.MolecularWeight} g/mol`} />
            <Metric label="XLogP" value={p.XLogP ?? "—"} />
            <Metric label="TPSA" value={p.TPSA !== undefined ? `${p.TPSA} Å²` : "—"} />
            <Metric label="H donors / acceptors" value={`${p.HBondDonorCount} / ${p.HBondAcceptorCount}`} />
            <Metric label="Rotatable bonds" value={p.RotatableBondCount ?? "—"} />
            <Metric label="Rule of five" value={c.lipinski_violations === 0 ? "✓ no violations" : `${c.lipinski_violations} violation(s)`}
              hint={Object.entries(c.lipinski).map(([k, ok]) => `${ok ? "✓" : "✗"} ${k}`).join("  ")} />
          </div>
          {c.description && <p className="small">{c.description} <i>— {c.description_source}</i></p>}
          {models.length > 0 && <MolViewer models={models} height={280} label={`3D conformer of ${c.title}`} />}
          {c.synonyms.length > 1 && <p className="small"><b>Also known as:</b> {c.synonyms.slice(1, 10).join("; ")}</p>}
          <div className="row-wrap">
            {c.sdf3d_url && <a className="btn btn-outline btn-sm" href={c.sdf3d_url} download={`CID_${c.cid}_3d.sdf`}>Download 3D SDF</a>}
            {c.sdf3d_url && <a className="btn btn-outline btn-sm" href={`/tools/docking?cid=${c.cid}`}>Dock this compound</a>}
            <a className="btn btn-outline btn-sm" href={c.url} target="_blank" rel="noopener">Open on PubChem</a>
          </div>
          <div style={{ marginTop: 12 }}>
            <AddToReport build={() => ({
              title: `PubChem — ${c.title} (CID ${c.cid})`, kind: "PubChem compound",
              computed: mdTable([["CID", c.cid], ["Formula", String(p.MolecularFormula)], ["Molecular weight", String(p.MolecularWeight)], ["XLogP", String(p.XLogP ?? "—")],
                ["TPSA (Å²)", String(p.TPSA ?? "—")], ["H-bond donors/acceptors", `${p.HBondDonorCount}/${p.HBondAcceptorCount}`], ["Lipinski violations", c.lipinski_violations], ["SMILES", String(p.SMILES)]]),
              software: "PubChem PUG REST (properties computed by PubChem)", ai_text: "", ai_model: "", sources: [c.url],
            })} />
          </div>
        </div>
      )}
    </>
  );
}

export default function DatabasesPage() {
  const [tab, setTab] = useState<Tab>("uniprot");
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("db") as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
    if (sp.get("q")) { setInput(sp.get("q")!); setQ(sp.get("q")!); }
  }, []);

  const open = useCallback((t: Tab, query: string) => {
    setTab(t); setInput(query); setQ(query);
    window.history.replaceState(null, "", `?db=${t}&q=${encodeURIComponent(query)}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const info = TABS.find((x) => x.id === tab)!;
  return (
    <>
      <h1 className="tools-title">🗄️ Biological databases</h1>
      <div className="panel">
        <div className="row-wrap" role="tablist" aria-label="Database">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`btn btn-sm ${tab === t.id ? "btn-primary" : "btn-outline"}`}
              onClick={() => { setTab(t.id); setQ(""); setInput(""); window.history.replaceState(null, "", `?db=${t.id}`); }}>{t.label}</button>
          ))}
        </div>
        <form className="row-wrap" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); open(tab, input.trim()); }}>
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={info.hint} value={input} onChange={(e) => setInput(e.target.value)} aria-label={`Search ${info.label}`} />
          <button className="btn btn-primary" type="submit" disabled={!input.trim()}>Search</button>
          <button className="btn btn-outline" type="button" onClick={() => open(tab, info.example)}>Example</button>
        </form>
        <p className="small" style={{ marginBottom: 0 }}>Live data from UniProt, the RCSB Protein Data Bank, AlphaFold DB, InterPro, Ensembl, NCBI ClinVar, Reactome, IEDB and PubChem, shown as the databases report it.</p>
      </div>
      {tab === "uniprot" && <UniProtView q={q} open={open} />}
      {tab === "pdb" && <PdbView q={q} open={open} />}
      {tab === "clinvar" && <ClinVarView q={q} />}
      {tab === "pubchem" && <PubChemView q={q} />}
      {tab === "alphafold" && <AlphaFoldView q={q} open={open as (t: string, q: string) => void} />}
      {tab === "interpro" && <InterProView q={q} open={open as (t: string, q: string) => void} />}
      {tab === "ensembl" && <EnsemblView q={q} open={open as (t: string, q: string) => void} />}
      {tab === "reactome" && <ReactomeView q={q} />}
      {tab === "iedb" && <IedbView q={q} open={open as (t: string, q: string) => void} />}
    </>
  );
}
