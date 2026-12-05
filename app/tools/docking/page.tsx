"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ErrorBox, Metric, saveBlob } from "../components";
import { mdTable } from "../lib";
import MolViewer from "../MolViewer";
import { PymolButton } from "../Handoff";

/* ---------- PDB helpers (pure text processing in the browser) ---------- */
type Atom = { rec: string; name: string; resn: string; chain: string; resi: string; x: number; y: number; z: number; el: string; line: string };
const SKIP_HET = new Set(["HOH", "WAT", "DOD", "NA", "CL", "K", "MG", "CA", "ZN", "MN", "FE", "CU", "NI", "CO", "CD", "IOD", "BR",
  "SO4", "PO4", "GOL", "EDO", "PEG", "PG4", "PGE", "ACT", "ACY", "DMS", "FMT", "TRS", "MES", "EPE", "BME", "CIT", "NO3", "IMD", "NH4"]);

function parsePdb(text: string): Atom[] {
  const out: Atom[] = [];
  for (const line of text.split(/\r?\n/)) {
    const rec = line.slice(0, 6).trim();
    if (rec !== "ATOM" && rec !== "HETATM") continue;
    const alt = line[16];
    if (alt !== " " && alt !== "A" && alt !== undefined) continue;
    out.push({ rec, name: line.slice(12, 16).trim(), resn: line.slice(17, 20).trim(), chain: line[21] || " ", resi: line.slice(22, 27).trim(),
      x: parseFloat(line.slice(30, 38)), y: parseFloat(line.slice(38, 46)), z: parseFloat(line.slice(46, 54)),
      el: (line.slice(76, 78).trim() || line.slice(12, 14).trim()).toUpperCase(), line });
  }
  return out;
}

type HetGroup = { key: string; resn: string; chain: string; resi: string; atoms: Atom[] };
function hetGroups(atoms: Atom[]): HetGroup[] {
  const m = new Map<string, HetGroup>();
  for (const a of atoms) {
    if (a.rec !== "HETATM" || SKIP_HET.has(a.resn)) continue;
    const key = `${a.resn} ${a.chain}${a.resi}`;
    if (!m.has(key)) m.set(key, { key, resn: a.resn, chain: a.chain, resi: a.resi, atoms: [] });
    m.get(key)!.atoms.push(a);
  }
  return [...m.values()].filter((g) => g.atoms.filter((a) => a.el !== "H").length >= 6);
}

function boxFor(atoms: Atom[], pad = 10) {
  const xs = atoms.map((a) => a.x), ys = atoms.map((a) => a.y), zs = atoms.map((a) => a.z);
  const c = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  const s = (v: number[]) => Math.min(30, Math.max(16, Math.max(...v) - Math.min(...v) + pad));
  return { cx: +c(xs).toFixed(2), cy: +c(ys).toFixed(2), cz: +c(zs).toFixed(2), sx: +s(xs).toFixed(1), sy: +s(ys).toFixed(1), sz: +s(zs).toFixed(1) };
}

function pdbqtModels(out: string) {
  return out.split(/^MODEL\s+\d+\s*$/m).slice(1).map((block, i) => {
    const m = block.match(/REMARK VINA RESULT:\s+(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)/);
    return { mode: i + 1, affinity: m ? +m[1] : NaN, rmsd_lb: m ? +m[2] : NaN, rmsd_ub: m ? +m[3] : NaN,
      pdbqt: "MODEL " + (i + 1) + "\n" + block.split(/^ENDMDL/m)[0] + "ENDMDL\n" };
  });
}

function contacts(pose: string, receptor: Atom[], cutoff = 4.0): string[] {
  const lig = pose.split("\n").filter((l) => l.startsWith("ATOM") || l.startsWith("HETATM"))
    .map((l) => [parseFloat(l.slice(30, 38)), parseFloat(l.slice(38, 46)), parseFloat(l.slice(46, 54))]);
  const res = new Set<string>();
  const c2 = cutoff * cutoff;
  for (const a of receptor) {
    if (a.rec !== "ATOM") continue;
    for (const [x, y, z] of lig) {
      if ((a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2 <= c2) { res.add(`${a.resn}${a.resi}${a.chain.trim() ? ":" + a.chain : ""}`); break; }
    }
  }
  return [...res];
}

/* ---------- loading the in-browser engines ---------- */
declare global {
  interface Window {
    PDBQTConvert?: { convert: (t: string, f: string, torsions: boolean, addH: boolean, gen3D: boolean, pH?: number) => Promise<string> };
  }
}
function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error(`Couldn't load ${src}`));
    document.head.appendChild(s);
  });
}
async function converter() {
  await loadScript("/webina/openbabel.js");
  await loadScript("/webina/PDBQTConvert.js");
  if (!window.PDBQTConvert) throw new Error("The structure converter didn't load.");
  return window.PDBQTConvert;
}

type VinaParams = Record<string, number | boolean>;
async function runVina(receptor: string, ligand: string, params: VinaParams, onLog: (t: string) => void): Promise<string> {
  const mod = await import(/* webpackIgnore: true */ "/webina/vina.1.0.5.js" as string);
  const Webina = mod.default;
  return new Promise((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let fsRef: any;
    let stderr = "";
    const inst = new Webina({
      noInitialRun: true,
      locateFile: (p: string) => `/webina/${p}`,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      preRun: [(This: any) => { This.FS.writeFile("/receptor.pdbqt", receptor); This.FS.writeFile("/ligand.pdbqt", ligand); fsRef = This; }],
      print: (t: string) => onLog(t),
      printErr: (t: string) => { stderr += t + "\n"; },
      onExit: () => {
        try { resolve(fsRef.FS.readFile("/ligand_out.pdbqt", { encoding: "utf8" })); }
        catch { reject(new Error("Vina finished without poses. " + stderr.slice(0, 300))); }
      },
      onAbort: (e: unknown) => reject(new Error("Vina stopped: " + String(e) + " " + stderr.slice(0, 300))),
    });
    // Newer Emscripten builds return a Promise of the module; older ones expose `.ready`.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Promise.resolve(inst.ready ?? inst).then((m: any) => {
      const args: string[] = [];
      Object.entries(params).forEach(([k, v]) => { if (v === true) args.push(`--${k}`); else if (v !== false) args.push(`--${k}`, String(v)); });
      args.push("--receptor", "/receptor.pdbqt", "--ligand", "/ligand.pdbqt", "--out", "/ligand_out.pdbqt");
      m.callMain(args);
    }).catch(reject);
  });
}

/* ---------- page ---------- */
export default function DockingPage() {
  const [isolated, setIsolated] = useState(true);
  const [pdbId, setPdbId] = useState("3PTB");
  const [recPdb, setRecPdb] = useState<string>("");
  const [recName, setRecName] = useState("");
  const [atoms, setAtoms] = useState<Atom[]>([]);
  const [chains, setChains] = useState<string[]>([]);
  const [useChains, setUseChains] = useState<string[]>([]);
  const [groups, setGroups] = useState<HetGroup[]>([]);
  const [site, setSite] = useState("");
  const [box, setBox] = useState({ cx: 0, cy: 0, cz: 0, sx: 20, sy: 20, sz: 20 });
  const [ligQuery, setLigQuery] = useState("benzamidine");
  const [ligText, setLigText] = useState("");
  const [ligFormat, setLigFormat] = useState("sdf");
  const [ligName, setLigName] = useState("");
  const [exh, setExh] = useState(8);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<Error | null>(null);
  const [log, setLog] = useState("");
  const [poses, setPoses] = useState<ReturnType<typeof pdbqtModels>>([]);
  const [outPdbqt, setOutPdbqt] = useState("");
  const [sel, setSel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);

  useEffect(() => {
    // Threads need a cross-origin-isolated page. After in-app navigation the headers aren't applied yet: reload once.
    if (!window.crossOriginIsolated) {
      if (!sessionStorage.getItem("bn-dock-reload")) { sessionStorage.setItem("bn-dock-reload", "1"); window.location.reload(); return; }
      setIsolated(false);
    } else sessionStorage.removeItem("bn-dock-reload");
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("pdb")) setPdbId(sp.get("pdb")!.toUpperCase());
    if (sp.get("cid")) setLigQuery(sp.get("cid")!);
  }, []);

  useEffect(() => {
    if (!busy.startsWith("Docking")) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [busy]);

  function useReceptor(text: string, name: string) {
    const a = parsePdb(text);
    if (!a.some((x) => x.rec === "ATOM")) throw new Error("No protein atoms found in this file.");
    const ch = [...new Set(a.filter((x) => x.rec === "ATOM").map((x) => x.chain))];
    const g = hetGroups(a);
    setRecPdb(text); setRecName(name); setAtoms(a); setChains(ch); setUseChains(ch); setGroups(g); setPoses([]);
    if (g.length) { setSite(g[0].key); setBox(boxFor(g[0].atoms)); }
    else { setSite(""); setBox(boxFor(a.filter((x) => x.rec === "ATOM"), 0)); }
  }

  async function loadPdb() {
    setBusy("Downloading structure…"); setErr(null);
    try {
      const id = pdbId.trim().toUpperCase();
      if (!/^[0-9][A-Z0-9]{3}$/.test(id)) throw new Error("A PDB ID has 4 characters, e.g. 3PTB.");
      const r = await fetch(`https://files.rcsb.org/download/${id}.pdb`);
      if (!r.ok) throw new Error(`${id} has no PDB-format file (very large structures are mmCIF-only). Upload a .pdb instead.`);
      useReceptor(await r.text(), id);
    } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  async function loadLigand() {
    setBusy("Fetching 3D structure from PubChem…"); setErr(null);
    try {
      const q = ligQuery.trim();
      const kind = /^\d+$/.test(q) ? "cid" : /[=#()[\]@]/.test(q) ? "smiles" : "name";
      const url = kind === "smiles"
        ? `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(q)}/SDF?record_type=3d`
        : `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${kind}/${encodeURIComponent(q)}/SDF?record_type=3d`;
      const r = await fetch(url);
      if (r.ok) { setLigText(await r.text()); setLigFormat("sdf"); setLigName(q); }
      else if (kind === "smiles") { setLigText(q); setLigFormat("smi"); setLigName(q); }   // 3D generated by Open Babel
      else throw new Error(`PubChem has no 3D structure for “${q}”. Try another name, a CID, or upload an SDF/MOL2.`);
    } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  const receptorForDocking = useMemo(() => recPdb.split(/\r?\n/).filter((l) => {
    if (!l.startsWith("ATOM")) return false;
    const alt = l[16];
    return (alt === " " || alt === "A") && useChains.includes(l[21] || " ");
  }).join("\n") + "\nEND\n", [recPdb, useChains]);

  async function dock() {
    setErr(null); setPoses([]); setLog(""); setOutPdbqt("");
    try {
      setBusy("Preparing receptor and ligand (Open Babel)…");
      const conv = await converter();
      const recQ = await conv.convert(receptorForDocking, "pdb", false, true, false, 7.4);
      const ligQ = await conv.convert(ligText, ligFormat, true, true, ligFormat === "smi", 7.4);
      if (!recQ.includes("ATOM")) throw new Error("Receptor preparation failed.");
      if (!/ATOM|HETATM/.test(ligQ)) throw new Error("Ligand preparation failed — check the ligand file.");
      started.current = Date.now(); setElapsed(0);
      setBusy("Docking with AutoDock Vina…");
      const cpu = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
      const out = await runVina(recQ, ligQ, {
        center_x: box.cx, center_y: box.cy, center_z: box.cz, size_x: box.sx, size_y: box.sy, size_z: box.sz,
        exhaustiveness: exh, num_modes: 9, energy_range: 3, seed: 42, cpu,
      }, (t) => setLog((l) => (l + t + "\n").slice(-4000)));
      const models = pdbqtModels(out);
      if (!models.length) throw new Error("Vina returned no poses.");
      setPoses(models); setOutPdbqt(out); setSel(0);
    } catch (e) { setErr(e as Error); }
    setBusy("");
  }

  const pose = poses[sel];
  const viewModels = useMemo(() => (pose ? [
    { data: receptorForDocking, format: "pdb" as const, style: "cartoon" as const },
    { data: pose.pdbqt, format: "pdbqt" as const, style: "stick" as const },
  ] : recPdb ? [{ data: recPdb, format: "pdb" as const, style: "cartoon" as const }] : []), [pose, receptorForDocking, recPdb]);
  const touching = useMemo(() => (pose ? contacts(pose.pdbqt, atoms.filter((a) => useChains.includes(a.chain))) : []), [pose, atoms, useChains]);

  return (
    <>
      <h1 className="tools-title">🧪 Molecular docking (AutoDock Vina)</h1>
      <div className="panel">
        <p style={{ marginTop: 0 }}>
          Dock a small molecule into a protein with <b>AutoDock Vina 1.2</b>. The calculation runs <b>on your own device</b>
          (via Webina) — nothing is uploaded, and it works best on a laptop or desktop.
        </p>
        {!isolated && <p className="small" style={{ color: "#b00020" }}>Your browser blocked multi-threading for this page. Docking will still run, but slower — try Chrome, Edge or Firefox.</p>}
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>1 · Receptor (protein)</h3>
        <div className="row-wrap">
          <input className="input" style={{ maxWidth: 140 }} value={pdbId} onChange={(e) => setPdbId(e.target.value)} placeholder="PDB ID" aria-label="PDB ID" />
          <button className="btn btn-primary" disabled={!!busy} onClick={loadPdb}>Load from PDB</button>
          <label className="btn btn-outline file-btn">Upload .pdb
            <input type="file" accept=".pdb,.ent" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { useReceptor(await f.text(), f.name); } catch (x) { setErr(x as Error); } } }} />
          </label>
        </div>
        {recPdb && (
          <>
            <p className="small"><b>{recName}</b> · {atoms.filter((a) => a.rec === "ATOM").length.toLocaleString()} protein atoms · waters, ions and bound ligands are removed before docking.</p>
            {chains.length > 1 && (
              <p className="small">Chains to keep: {chains.map((c) => (
                <label key={c} style={{ marginRight: 10 }}><input type="checkbox" checked={useChains.includes(c)}
                  onChange={(e) => setUseChains(e.target.checked ? [...useChains, c] : useChains.filter((x) => x !== c))} /> {c}</label>
              ))}</p>
            )}
            <label className="small">Binding site{" "}
              <select value={site} onChange={(e) => { const g = groups.find((x) => x.key === e.target.value); setSite(e.target.value);
                if (g) setBox(boxFor(g.atoms)); else setBox(boxFor(atoms.filter((a) => a.rec === "ATOM"), 0)); }}>
                {groups.map((g) => <option key={g.key} value={g.key}>Around bound ligand {g.key}</option>)}
                <option value="">Whole protein centre (blind)</option>
              </select>
            </label>
            <div className="settings-grid" style={{ marginTop: 8 }}>
              {(["cx", "cy", "cz", "sx", "sy", "sz"] as const).map((k) => (
                <label key={k} className="small">{k[0] === "c" ? `Centre ${k[1]} (Å)` : `Size ${k[1]} (Å)`}
                  <input className="input" type="number" step="0.5" value={box[k]} onChange={(e) => setBox({ ...box, [k]: Number(e.target.value) })} />
                </label>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>2 · Ligand (small molecule)</h3>
        <div className="row-wrap">
          <input className="input" style={{ flex: 1, minWidth: 180 }} value={ligQuery} onChange={(e) => setLigQuery(e.target.value)} placeholder="Name, PubChem CID or SMILES" aria-label="Ligand" />
          <button className="btn btn-primary" disabled={!!busy || !ligQuery.trim()} onClick={loadLigand}>Get from PubChem</button>
          <label className="btn btn-outline file-btn">Upload SDF/MOL2/PDB
            <input type="file" accept=".sdf,.mol,.mol2,.pdb" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return;
              setLigText(await f.text()); setLigFormat(f.name.split(".").pop()!.toLowerCase().replace("mol", "mol").replace("sdf", "sdf")); setLigName(f.name); }} />
          </label>
        </div>
        {ligText && <p className="small"><b>{ligName}</b> ready ({ligFormat.toUpperCase()}{ligFormat === "smi" ? " — 3D will be generated by Open Babel" : ""}).</p>}
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0, fontSize: "1.05rem" }}>3 · Dock</h3>
        <label className="small">Exhaustiveness{" "}
          <select value={exh} onChange={(e) => setExh(Number(e.target.value))}>
            {[4, 8, 16, 32].map((x) => <option key={x} value={x}>{x}{x === 8 ? " (Vina default)" : x === 4 ? " (quick)" : ""}</option>)}
          </select>
        </label>
        <div className="row-wrap" style={{ marginTop: 10 }}>
          <button className="btn btn-primary" disabled={!!busy || !recPdb || !ligText} onClick={dock}>Run docking</button>
          <span className="small">Random seed 42 · up to 9 poses · energy range 3 kcal/mol</span>
        </div>
        {busy && <p className="small" aria-live="polite">⏳ {busy}{busy.startsWith("Docking") ? ` ${elapsed}s — small ligands take ~10–60 s, flexible ones several minutes.` : ""}</p>}
        {log && busy.startsWith("Docking") && <pre className="alignment" style={{ maxHeight: 120 }}>{log.split("\n").slice(-6).join("\n")}</pre>}
      </div>

      <ErrorBox error={err} />

      {recPdb && !poses.length && viewModels.length > 0 && (
        <div className="panel" style={{ marginTop: 14 }}>
          <MolViewer models={viewModels} height={300} label={`Structure ${recName}`} />
        </div>
      )}

      {poses.length > 0 && pose && (
        <>
          <div className="panel" style={{ marginTop: 14 }}>
            <Label kind="computed">Computed · AutoDock Vina 1.2.3 (Webina) · Open Babel preparation</Label>
            <div className="metric-grid">
              <Metric label="Best affinity" value={`${poses[0].affinity.toFixed(1)} kcal/mol`} />
              <Metric label="Poses" value={poses.length} />
              <Metric label="Receptor" value={recName} />
              <Metric label="Ligand" value={ligName} />
            </div>
            <MolViewer models={viewModels} height={340} label={`Docked pose ${pose.mode}`} />
            <p className="small"><b>Pose {pose.mode}</b> ({pose.affinity} kcal/mol) contacts within 4 Å: {touching.join(", ") || "—"}</p>
            <div style={{ overflowX: "auto" }}>
              <table className="data-table">
                <thead><tr><th>Pose</th><th>Affinity (kcal/mol)</th><th>RMSD l.b.</th><th>RMSD u.b.</th><th></th></tr></thead>
                <tbody>{poses.map((p, i) => (
                  <tr key={p.mode}><td>{p.mode}</td><td>{p.affinity}</td><td>{p.rmsd_lb}</td><td>{p.rmsd_ub}</td>
                    <td><button className={`btn btn-sm ${sel === i ? "btn-primary" : "btn-outline"}`} onClick={() => setSel(i)}>View</button></td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="row-wrap" style={{ marginTop: 10 }}>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([outPdbqt], { type: "text/plain" }), `docked_${recName}_${ligName}.pdbqt`.replace(/[^A-Za-z0-9_.-]/g, "_"))}>Download poses (.pdbqt)</button>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([receptorForDocking], { type: "text/plain" }), `receptor_${recName}.pdb`.replace(/[^A-Za-z0-9_.-]/g, "_"))}>Download prepared receptor (.pdb)</button>
              <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([
                `receptor = receptor.pdbqt\nligand = ligand.pdbqt\ncenter_x = ${box.cx}\ncenter_y = ${box.cy}\ncenter_z = ${box.cz}\nsize_x = ${box.sx}\nsize_y = ${box.sy}\nsize_z = ${box.sz}\nexhaustiveness = ${exh}\nnum_modes = 9\nenergy_range = 3\nseed = 42\n`],
                { type: "text/plain" }), "vina_config.txt")}>Vina config (reproduce offline)</button>
              <PymolButton label="PyMOL script (.pml)" spec={{ name: `receptor_${recName}`, file: `receptor_${recName}.pdb`.replace(/[^A-Za-z0-9_.-]/g, "_"),
                ligandFile: `docked_${recName}_${ligName}.pdbqt`.replace(/[^A-Za-z0-9_.-]/g, "_") }} />
            </div>
            <p className="small" style={{ marginBottom: 0 }}>
              For PyMOL: download the prepared receptor and the poses into the same folder as the .pml script, then run the script.<br />
              Vina scores estimate binding affinity (more negative = stronger predicted binding); they are not measured values.
              Validate by redocking a known ligand (e.g. 3PTB + benzamidine) and compare with experiments before drawing conclusions.
            </p>
          </div>
          <div style={{ marginTop: 14 }}>
            <AddToReport build={() => ({
              title: `Docking — ${ligName} into ${recName}`, kind: "Molecular docking",
              computed: mdTable([["Receptor", recName], ["Ligand", ligName], ["Box centre (Å)", `${box.cx}, ${box.cy}, ${box.cz}`],
                ["Box size (Å)", `${box.sx} × ${box.sy} × ${box.sz}`], ["Exhaustiveness", exh], ["Best affinity (kcal/mol)", poses[0].affinity],
                ["Contacts (pose 1, ≤4 Å)", contacts(poses[0].pdbqt, atoms).join(", ")]]) +
                "\n\n| Pose | Affinity (kcal/mol) | RMSD l.b. | RMSD u.b. |\n|---|---|---|---|\n" +
                poses.map((p) => `| ${p.mode} | ${p.affinity} | ${p.rmsd_lb} | ${p.rmsd_ub} |`).join("\n"),
              software: "AutoDock Vina 1.2.3 via Webina (WebAssembly); Open Babel for PDBQT preparation", ai_text: "", ai_model: "", sources: [],
            })} />
          </div>
        </>
      )}
      <p className="small" style={{ marginTop: 14 }}>
        Powered by <a href="https://github.com/durrantlab/webina" target="_blank" rel="noopener">Webina</a> (Apache-2.0) and
        Open Babel (GPL-2.0, <a href="/webina/README.txt">licences &amp; source</a>). Please cite AutoDock Vina (Eberhardt et al. 2021; Trott &amp; Olson 2010) and Webina (Kochnev et al. 2020).
      </p>
    </>
  );
}
