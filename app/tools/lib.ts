// Shared client helpers for the BioNexus tools.

import { trackAnalysis } from "../lib/analytics";

export class ApiError extends Error {
  details: string;
  status: number;
  constructor(message: string, status: number, details = "") {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init || {};
  let res: Response;
  try {
    res = await fetch(`/api/py/${path}`, {
      ...rest,
      method: rest.method || (json !== undefined ? "POST" : "GET"),
      headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers || {}) } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError("Can't reach BioNexus — check your internet connection and try again.", 0);
  }
  if (!res.ok) {
    let body: { error?: string; details?: string; detail?: unknown } = {};
    try { body = await res.json(); } catch { /* not JSON */ }
    const msg = body.error
      || (Array.isArray(body.detail) ? "Please check your input and try again." : "")
      || `Something went wrong (${res.status}). Please try again.`;
    throw new ApiError(msg, res.status, body.details || "");
  }
  // A successful POST means an analysis actually ran, which is the only thing
  // worth counting as a conversion. GETs (examples, lookups) are not counted.
  if (json !== undefined || rest.method === "POST") {
    trackAnalysis(path.split("/")[0] || "unknown");
  }
  const type = res.headers.get("content-type") || "";
  return (type.includes("application/json") ? res.json() : res.blob()) as Promise<T>;
}

// ---------------- report basket (kept in this browser only) ----------------
export type ReportItem = {
  id: string;
  title: string;
  kind: string;
  computed: string;
  software: string;
  ai_text: string;
  ai_model: string;
  sources: string[];
};

const KEY = "bionexus-report-v1";

export function loadBasket(): ReportItem[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

export function saveBasket(items: ReportItem[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event("bionexus-basket"));
}

export function addToBasket(item: Omit<ReportItem, "id">) {
  const items = loadBasket();
  items.push({ ...item, id: Math.random().toString(36).slice(2) });
  saveBasket(items);
}

export function mdTable(rows: [string, string | number | null | undefined][]): string {
  return ["| Property | Value |", "|---|---|", ...rows.map(([k, v]) => `| ${k} | ${v ?? "—"} |`)].join("\n");
}
