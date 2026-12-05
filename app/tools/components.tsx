"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Label from "../components/Label";
import { ApiError, addToBasket, api, loadBasket } from "./lib";

// ---------------- navigation ----------------
const TOOLS = [
  { href: "/tools", label: "Home", icon: "⌂" },
  { href: "/tools/dna", label: "DNA", icon: "🧬" },
  { href: "/tools/protein", label: "Protein", icon: "🧪" },
  { href: "/tools/blast", label: "BLAST", icon: "🔎" },
  { href: "/tools/databases", label: "Databases", icon: "🗄️" },
  { href: "/tools/variants", label: "Variants", icon: "🔬" },
  { href: "/tools/expression", label: "Express.", icon: "🔥" },
  { href: "/tools/singlecell", label: "Single-cell", icon: "🧫" },
  { href: "/tools/phylogeny", label: "Trees", icon: "🌳" },
  { href: "/tools/docking", label: "Docking", icon: "⚗️" },
  { href: "/tools/amr", label: "AMR", icon: "💊" },
  { href: "/tools/microbiome", label: "Microbiome", icon: "🦠" },
  { href: "/tools/visualise", label: "Charts", icon: "📊" },
  { href: "/tools/papers", label: "Papers", icon: "📄" },
  { href: "/tools/ai-models", label: "AI models", icon: "🤖" },
  { href: "/tools/assistant", label: "Ask AI", icon: "💬" },
  { href: "/tools/report", label: "Report", icon: "📑" },
];

export function ToolsNav() {
  const path = usePathname();
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => setCount(loadBasket().length);
    update();
    window.addEventListener("bionexus-basket", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("bionexus-basket", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  useEffect(() => {
    // On phones the tab bar scrolls sideways: keep the current tool visible.
    document.querySelector(".tools-nav a.active")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [path]);
  return (
    <nav className="tools-nav" aria-label="BioNexus tools">
      {TOOLS.map((t) => {
        const active = t.href === "/tools" ? path === "/tools" : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "active" : ""}>
            <span aria-hidden="true">{t.icon}</span>
            <span>{t.label}{t.href === "/tools/report" && count > 0 ? ` (${count})` : ""}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// ---------------- feedback ----------------
export function ErrorBox({ error }: { error: ApiError | Error | null }) {
  if (!error) return null;
  const details = (error as ApiError).details;
  return (
    <div className="err-box" role="alert">
      {error.message}
      {details ? (
        <details style={{ marginTop: 6 }}>
          <summary className="small">Technical details</summary>
          <code className="small" style={{ wordBreak: "break-word" }}>{details}</code>
        </details>
      ) : null}
    </div>
  );
}

export function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="metric-tile" title={hint}>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

// ---------------- charts (lightweight SVG, drawn from computed data only) ----------------
export function BarChart({ data, colors, unit = "", height = 110 }: {
  data: { label: string; value: number }[]; colors?: Record<string, string>; unit?: string; height?: number;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const w = 100 / data.length;
  return (
    <svg viewBox={`0 0 100 ${height / 2}`} className="chart" role="img"
      aria-label={data.map((d) => `${d.label} ${d.value}${unit}`).join(", ")}>
      {data.map((d, i) => {
        const h = (d.value / max) * (height / 2 - 14);
        return (
          <g key={d.label}>
            <rect x={i * w + w * 0.15} y={height / 2 - 8 - h} width={w * 0.7} height={h} rx="0.8"
              fill={colors?.[d.label] || "var(--teal)"} />
            <text x={i * w + w / 2} y={height / 2 - 1.5} textAnchor="middle" className="chart-label">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function LineChart({ x, y, refLines = [], yLabel, xLabel, color = "var(--teal)" }: {
  x: number[]; y: number[]; refLines?: { y: number; label: string }[]; yLabel: string; xLabel: string; color?: string;
}) {
  if (!x.length) return null;
  const W = 300, H = 140, P = 26;
  const minY = Math.min(...y, ...refLines.map((r) => r.y)), maxY = Math.max(...y, ...refLines.map((r) => r.y));
  const span = maxY - minY || 1;
  // Left margin wide enough for the longest y-axis label (e.g. "-204.6"), so nothing is clipped.
  const PL = Math.max(P, 8 + 5.4 * Math.max(maxY.toFixed(1).length, minY.toFixed(1).length));
  const sx = (v: number) => PL + ((v - x[0]) / ((x[x.length - 1] - x[0]) || 1)) * (W - PL - 6);
  const sy = (v: number) => H - P + 6 - ((v - minY) / span) * (H - P - 6);
  const path = x.map((xv, i) => `${i ? "L" : "M"}${sx(xv).toFixed(1)},${sy(y[i]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${yLabel} by ${xLabel}`}>
      <line x1={PL} y1={H - P + 6} x2={W - 6} y2={H - P + 6} className="axis" />
      <line x1={PL} y1={6} x2={PL} y2={H - P + 6} className="axis" />
      {refLines.map((r) => (
        <g key={r.label}>
          <line x1={PL} x2={W - 6} y1={sy(r.y)} y2={sy(r.y)} className="ref-line" />
          <text x={W - 8} y={sy(r.y) - 2} textAnchor="end" className="chart-label">{r.label}</text>
        </g>
      ))}
      <path d={path} fill="none" stroke={color} strokeWidth="1.6" />
      <text x={PL} y={H - 4} className="chart-label">{x[0]}</text>
      <text x={W - 6} y={H - 4} textAnchor="end" className="chart-label">{x[x.length - 1]} {xLabel}</text>
      <text x={PL - 3} y={sy(maxY) + 3} textAnchor="end" className="chart-label">{maxY.toFixed(1)}</text>
      <text x={PL - 3} y={sy(minY)} textAnchor="end" className="chart-label">{minY.toFixed(1)}</text>
    </svg>
  );
}

// ---------- downloads ----------
export function saveBlob(blob: Blob, name: string) {
  // Inside the BioNexus Android app, hand the file to the app (saved to Downloads).
  const bridge = (window as unknown as { BioNexusDownloads?: { save: (d: string, n: string, m: string) => void } }).BioNexusDownloads;
  if (bridge) {
    const fr = new FileReader();
    fr.onloadend = () => bridge.save(String(fr.result), name, blob.type || "application/octet-stream");
    fr.readAsDataURL(blob);
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Copies computed colours/fonts into the SVG so it looks the same outside the page. */
function standaloneSvg(svg: SVGSVGElement, title: string): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = svg.querySelectorAll("*");
  clone.querySelectorAll("*").forEach((el, i) => {
    const cs = getComputedStyle(src[i]);
    const style = ["fill", "stroke", "stroke-width", "stroke-dasharray", "font-size", "font-family", "opacity"]
      .map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
    el.setAttribute("style", style);
  });
  const vb = svg.viewBox.baseVal;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(vb.width * 4));
  clone.setAttribute("height", String(vb.height * 4));
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", String(vb.x)); bg.setAttribute("y", String(vb.y));
  bg.setAttribute("width", String(vb.width)); bg.setAttribute("height", String(vb.height)); bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, clone.firstChild);
  const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
  t.textContent = title; clone.insertBefore(t, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

export function ChartCard({ title, note, file, csv, children, kind = "computed" }: {
  title: string; note?: string; file: string; csv: string; children: React.ReactNode; kind?: "computed" | "ai" | "data";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const svg = () => ref.current?.querySelector("svg") as SVGSVGElement | null;
  return (
    <div className="panel" style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={{ margin: 0, fontSize: "1.05rem" }}>{title}</h3>
        <Label kind={kind}>{kind === "ai" ? "AI model prediction" : kind === "data" ? "Database" : "Computed"}</Label>
      </div>
      <div ref={ref} style={{ marginTop: 10 }}>{children}</div>
      {note && <p className="small" style={{ margin: "8px 0 0" }}>{note}</p>}
      <div className="row-wrap" style={{ marginTop: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={() => {
          const s = svg(); if (s) saveBlob(new Blob([standaloneSvg(s, title)], { type: "image/svg+xml" }), `${file}.svg`);
        }}>Download SVG</button>
        <button className="btn btn-outline btn-sm" onClick={() => {
          const s = svg(); if (!s) return;
          const img = new Image();
          const url = URL.createObjectURL(new Blob([standaloneSvg(s, title)], { type: "image/svg+xml" }));
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.width; c.height = img.height;
            c.getContext("2d")!.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            c.toBlob((b) => b && saveBlob(b, `${file}.png`), "image/png");
          };
          img.src = url;
        }}>Download PNG</button>
        <button className="btn btn-outline btn-sm" onClick={() => saveBlob(new Blob([csv], { type: "text/csv" }), `${file}.csv`)}>
          Download data (CSV)
        </button>
      </div>
    </div>
  );
}



export type ScatterPoint = { x: number; y: number; group: string; label?: string };

/** Scatter plot (volcano / MA) drawn from computed values. Labels the given points. */
export function ScatterChart({ points, colors, xLabel, yLabel, vLines = [], hLines = [], labelled = [], radius }: {
  points: ScatterPoint[]; colors: Record<string, string>; xLabel: string; yLabel: string;
  vLines?: number[]; hLines?: number[]; labelled?: ScatterPoint[]; radius?: number;
}) {
  if (!points.length) return null;
  const W = 320, H = 220, L = 34, B = 26, T = 8, R = 8;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  let minX = Math.min(...xs, ...vLines), maxX = Math.max(...xs, ...vLines);
  const minY = Math.min(0, ...ys), maxY = Math.max(...ys, ...hLines) * 1.05 || 1;
  if (minX === maxX) { minX -= 1; maxX += 1; }
  const sx = (v: number) => L + ((v - minX) / (maxX - minX)) * (W - L - R);
  const sy = (v: number) => H - B - ((v - minY) / ((maxY - minY) || 1)) * (H - B - T);
  // draw non-significant first so coloured points sit on top
  const ordered = [...points].sort((a, b) => (a.group === "ns" ? -1 : 0) - (b.group === "ns" ? -1 : 0));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${yLabel} against ${xLabel}`}>
      <line x1={L} y1={H - B} x2={W - R} y2={H - B} className="axis" />
      <line x1={L} y1={T} x2={L} y2={H - B} className="axis" />
      {vLines.map((v) => <line key={`v${v}`} x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="ref-line" />)}
      {hLines.map((h) => <line key={`h${h}`} x1={L} x2={W - R} y1={sy(h)} y2={sy(h)} className="ref-line" />)}
      {ordered.map((p, i) => (
        <circle key={i} cx={sx(p.x).toFixed(1)} cy={sy(p.y).toFixed(1)} r={radius ?? (p.group === "ns" ? 1.1 : 1.6)}
          fill={colors[p.group] || "#888"} opacity={p.group === "ns" ? 0.45 : 0.9} />
      ))}
      {labelled.map((p) => (
        <text key={p.label} x={sx(p.x) + 2.5} y={sy(p.y) - 2} className="chart-label" style={{ fontSize: 5.5 }}>{p.label}</text>
      ))}
      <text x={L} y={H - 8} className="chart-label">{minX.toFixed(1)}</text>
      <text x={W - R} y={H - 8} textAnchor="end" className="chart-label">{maxX.toFixed(1)}</text>
      <text x={(L + W) / 2} y={H - 3} textAnchor="middle" className="chart-label" style={{ fontSize: 7 }}>{xLabel}</text>
      <text x={L - 3} y={sy(maxY / 1.05) + 3} textAnchor="end" className="chart-label">{(maxY / 1.05).toFixed(1)}</text>
      <text x={L - 3} y={H - B} textAnchor="end" className="chart-label">{Math.abs(minY) < 10 ? minY.toFixed(1) : minY.toFixed(0)}</text>
      <text x={9} y={(T + H - B) / 2} transform={`rotate(-90 9 ${(T + H - B) / 2})`} textAnchor="middle" className="chart-label" style={{ fontSize: 7 }}>{yLabel}</text>
    </svg>
  );
}

/** Heatmap of z-scores (blue = low, red = high). */
export function Heatmap({ rows, samples, groups, range = [-2, 2] }: {
  rows: { gene: string; z: (number | null)[] }[]; samples: string[]; groups: string[]; range?: [number, number];
}) {
  if (!rows.length) return null;
  const cell = 12, labelW = 62, top = 46, W = labelW + samples.length * cell + 6, H = top + rows.length * cell + 4;
  const color = (z: number | null) => {
    if (z === null) return "#dddddd";
    const mid = (range[0] + range[1]) / 2, half = (range[1] - range[0]) / 2 || 1;
    const v = Math.max(-1, Math.min(1, (z - mid) / half));
    const mix = (a: number, b: number) => Math.round(a + (b - a) * Math.abs(v));
    return v >= 0 ? `rgb(${mix(247, 192)},${mix(247, 57)},${mix(247, 43)})` : `rgb(${mix(247, 31)},${mix(247, 111)},${mix(247, 178)})`;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Heatmap of top genes (z-scores)">
      {samples.map((s, j) => (
        <g key={s}>
          <rect x={labelW + j * cell} y={top - 6} width={cell - 1} height={4} fill={groups[j] === "control" ? "#1F6FB2" : "#C8811A"} />
          <text x={labelW + j * cell + cell / 2} y={top - 9} transform={`rotate(-60 ${labelW + j * cell + cell / 2} ${top - 9})`}
            className="chart-label" style={{ fontSize: 5 }}>{s.slice(0, 14)}</text>
        </g>
      ))}
      {rows.map((r, i) => (
        <g key={r.gene}>
          <text x={labelW - 3} y={top + i * cell + cell * 0.7} textAnchor="end" className="chart-label" style={{ fontSize: 5.5 }}>{r.gene.slice(0, 14)}</text>
          {r.z.map((z, j) => <rect key={j} x={labelW + j * cell} y={top + i * cell} width={cell - 1} height={cell - 1} fill={color(z)} />)}
        </g>
      ))}
    </svg>
  );
}

// ---------------- AI explanation panel ----------------
type AiResult = { text: string; model: string; provider: string; remaining: number };

export function AiPanel({ request, onResult }: {
  request: (context: string) => Promise<AiResult>;
  onResult?: (r: AiResult) => void;
}) {
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState<Error | null>(null);
  return (
    <div className="panel ai-panel">
      <Label kind="ai">AI explanation · verify</Label>
      <p className="small" style={{ margin: "8px 0 10px" }}>
        The AI receives only the values computed above and explains them. It never calculates numbers itself.
      </p>
      <input className="input" placeholder="Optional context (organism, experiment…)" value={context}
        maxLength={500} onChange={(e) => setContext(e.target.value)} />
      <button className="btn btn-outline" style={{ marginTop: 10 }} disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const r = await request(context);
          setResult(r); onResult?.(r);
        } catch (e) { setError(e as Error); }
        setBusy(false);
      }}>{busy ? "Explaining…" : "Explain these results with AI"}</button>
      <div style={{ marginTop: 12 }}><ErrorBox error={error} /></div>
      {result && (
        <div className="ai-output">
          <Markdown text={result.text} />
          <p className="small">AI · {result.provider} {result.model} · {result.remaining} AI requests left this hour</p>
        </div>
      )}
    </div>
  );
}

export function AddToReport({ build }: { build: () => Parameters<typeof addToBasket>[0] }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn btn-primary" onClick={() => { addToBasket(build()); setDone(true); setTimeout(() => setDone(false), 2500); }}>
      {done ? "✓ Added to report" : "➕ Add to my report"}
    </button>
  );
}

// ---------------- minimal, safe markdown renderer for AI text ----------------
function inline(s: string, key: string) {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={key + i}>{p.slice(2, -2)}</strong>
    : p.startsWith("`") && p.endsWith("`") ? <code key={key + i}>{p.slice(1, -1)}</code>
    : p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <em key={key + i}>{p.slice(1, -1)}</em>
    : p);
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  let table: string[][] = [];
  const flush = (k: number) => {
    if (list.length) { out.push(<ul key={"ul" + k}>{list.map((l, i) => <li key={i}>{inline(l, `${k}-${i}`)}</li>)}</ul>); list = []; }
    if (table.length) {
      const [head, ...body] = table;
      out.push(<div className="md-table" key={"t" + k}><table><thead><tr>{head.map((c, i) => <th key={i}>{inline(c, `h${k}${i}`)}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{inline(c, `c${k}${i}${j}`)}</td>)}</tr>)}</tbody></table></div>);
      table = [];
    }
  };
  lines.forEach((raw, k) => {
    const l = raw.trim();
    if (/^\|.*\|$/.test(l)) {
      if (list.length) flush(k);
      if (!/^\|[\s:|-]+\|$/.test(l)) table.push(l.slice(1, -1).split("|").map((c) => c.trim()));
      return;
    }
    if (/^([-*•]|\d+[.)])\s+/.test(l)) { if (table.length) flush(k); list.push(l.replace(/^([-*•]|\d+[.)])\s+/, "")); return; }
    flush(k);
    if (!l) return;
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) out.push(<h4 key={k} className="md-h">{inline(h[2], "h" + k)}</h4>);
    else out.push(<p key={k}>{inline(l, "p" + k)}</p>);
  });
  flush(lines.length);
  return <div className="md">{out}</div>;
}
