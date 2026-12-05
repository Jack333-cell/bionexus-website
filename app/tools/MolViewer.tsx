"use client";

import { useEffect, useRef, useState } from "react";

type Model = { data: string; format: "pdb" | "cif" | "mmcif" | "sdf" | "pdbqt" | "mol2"; style?: "cartoon" | "stick" | "sphere"; color?: string };

/** Interactive 3D molecule viewer (3Dmol.js, BSD licence). Drag to rotate, pinch/scroll to zoom. */
export default function MolViewer({ models, height = 340, surface = false, label }: {
  models: Model[]; height?: number; surface?: boolean; label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<unknown>(null);
  const [err, setErr] = useState("");
  const [style, setStyle] = useState<"cartoon" | "stick" | "sphere" | "auto">("auto");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const $3Dmol = await import("3dmol");
        if (cancelled || !box.current) return;
        box.current.innerHTML = "";
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v: any = $3Dmol.createViewer(box.current, { backgroundColor: "white", antialias: true });
        viewer.current = v;
        models.forEach((m, i) => {
          const mdl = v.addModel(m.data, m.format === "mmcif" ? "cif" : m.format);
          const s = style === "auto" ? (m.style || "cartoon") : style;
          const sel = { model: mdl };
          if (s === "cartoon") {
            // With a docked ligand on top, keep the protein slightly see-through so the ligand stays visible.
            const cartoon = m.color === "plddt"
              // AlphaFold confidence colours (pLDDT is stored in the B-factor column).
              ? { colorfunc: (a: { b: number }) => (a.b >= 90 ? "#0053D6" : a.b >= 70 ? "#65CBF3" : a.b >= 50 ? "#FFDB13" : "#FF7D45") }
              : { color: m.color || "spectrum" };
            v.setStyle(sel, { cartoon: { ...cartoon, opacity: models.length > 1 ? 0.75 : 1 } });
            v.setStyle({ model: mdl, hetflag: true }, { stick: { colorscheme: "greenCarbon", radius: 0.25 } });
            v.setStyle({ model: mdl, resn: "HOH" }, {});
          } else if (s === "stick") {
            v.setStyle(sel, { stick: { colorscheme: i === 0 && models.length > 1 ? "whiteCarbon" : "magentaCarbon", radius: i > 0 ? 0.32 : 0.2 } });
          } else {
            v.setStyle(sel, { sphere: { colorscheme: "Jmol" } });
          }
        });
        if (surface && models.length) {
          v.addSurface($3Dmol.SurfaceType.VDW, { opacity: 0.25, color: "white" }, { model: v.getModel(0) });
        }
        if (models.length > 1) {
          // Protein + ligand: centre on the ligand (last model) with the pocket around it.
          v.zoomTo({ model: v.getModel(models.length - 1) });
          v.zoom(0.22);
        } else v.zoomTo();
        v.render();
        setErr("");
      } catch {
        if (!cancelled) setErr("Couldn't draw this structure in 3D on this device.");
      }
    })();
    return () => { cancelled = true; };
  }, [models, style, surface]);

  return (
    <div>
      <div ref={box} role="img" aria-label={label || "3D molecular structure"}
        style={{ width: "100%", height, position: "relative", borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden", touchAction: "none" }} />
      {err && <p className="small" style={{ color: "var(--danger, #b00020)" }}>{err}</p>}
      <div className="row-wrap" style={{ marginTop: 8 }}>
        {(["auto", "cartoon", "stick", "sphere"] as const).map((s) => (
          <button key={s} className={`btn btn-sm ${style === s ? "btn-primary" : "btn-outline"}`} onClick={() => setStyle(s)}>
            {s === "auto" ? "Default" : s[0].toUpperCase() + s.slice(1)}
          </button>
        ))}
        <span className="small">Drag to rotate · pinch or scroll to zoom</span>
      </div>
    </div>
  );
}
