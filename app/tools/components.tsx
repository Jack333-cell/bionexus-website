"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Label from "../components/Label";
import { ApiError, addToBasket, api, loadBasket } from "./lib";

// ---------------- navigation ----------------
const TOOLS = [
  { href: "/tools", label: "Home", icon: "⌂" },
  { href: "/tools/dna", label: "DNA", icon: "🧬" },
  { href: "/tools/protein", label: "Protein", icon: "🧪" },
  { href: "/tools/visualise", label: "Charts", icon: "📊" },
  { href: "/tools/papers", label: "Papers", icon: "📄" },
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
  const sx = (v: number) => P + ((v - x[0]) / ((x[x.length - 1] - x[0]) || 1)) * (W - P - 6);
  const sy = (v: number) => H - P + 6 - ((v - minY) / span) * (H - P - 6);
  const path = x.map((xv, i) => `${i ? "L" : "M"}${sx(xv).toFixed(1)},${sy(y[i]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${yLabel} by ${xLabel}`}>
      <line x1={P} y1={H - P + 6} x2={W - 6} y2={H - P + 6} className="axis" />
      <line x1={P} y1={6} x2={P} y2={H - P + 6} className="axis" />
      {refLines.map((r) => (
        <g key={r.label}>
          <line x1={P} x2={W - 6} y1={sy(r.y)} y2={sy(r.y)} className="ref-line" />
          <text x={W - 8} y={sy(r.y) - 2} textAnchor="end" className="chart-label">{r.label}</text>
        </g>
      ))}
      <path d={path} fill="none" stroke={color} strokeWidth="1.6" />
      <text x={P} y={H - 4} className="chart-label">{x[0]}</text>
      <text x={W - 6} y={H - 4} textAnchor="end" className="chart-label">{x[x.length - 1]} {xLabel}</text>
      <text x={P - 3} y={sy(maxY) + 3} textAnchor="end" className="chart-label">{maxY.toFixed(1)}</text>
      <text x={P - 3} y={sy(minY)} textAnchor="end" className="chart-label">{minY.toFixed(1)}</text>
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
