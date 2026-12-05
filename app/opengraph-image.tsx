import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "BioNexus — free online bioinformatics and biotechnology analysis tools";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public", "logo-mark-transparent.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  const tools = ["BLAST", "RNA-seq / DESeq2", "Single-cell", "Docking", "Phylogenetics", "AlphaFold", "Microbiome", "AMR genes"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
        background: "linear-gradient(135deg, #062a30 0%, #0c3d44 55%, #14646a 100%)", color: "#eaf4f2", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} width={96} height={96} alt="" />
          <div style={{ fontSize: 60, fontWeight: 700, letterSpacing: -1 }}>BioNexus</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontSize: 52, fontWeight: 700, lineHeight: 1.15, maxWidth: 940 }}>Free online bioinformatics and biotechnology analysis</div>
          <div style={{ fontSize: 28, color: "#9fd6d3" }}>Connecting Bioinformatics. Empowering Intelligence.</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {tools.map((t) => (
            <div key={t} style={{ display: "flex", fontSize: 22, padding: "8px 18px", borderRadius: 999, background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.22)" }}>{t}</div>
          ))}
          <div style={{ display: "flex", fontSize: 22, padding: "8px 18px", marginLeft: "auto", color: "#9fd6d3" }}>bionexus.co.ke</div>
        </div>
      </div>
    ),
    size,
  );
}
