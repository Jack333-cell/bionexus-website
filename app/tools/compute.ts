// Client for the BioNexus compute service (Hugging Face Space) used by single-cell and AI-model tools.
import { ApiError } from "./lib";

export const COMPUTE_URL = (process.env.NEXT_PUBLIC_COMPUTE_URL || "").replace(/\/$/, "");
export const computeReady = () => COMPUTE_URL.length > 0;

export async function compute<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  if (!COMPUTE_URL) throw new ApiError("The BioNexus compute server isn't connected yet. Please check back soon.", 503);
  const { json, ...rest } = init || {};
  let res: Response;
  try {
    res = await fetch(`${COMPUTE_URL}/${path}`, {
      ...rest,
      method: rest.method || (json !== undefined || rest.body ? "POST" : "GET"),
      headers: json !== undefined ? { "Content-Type": "application/json" } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError("Can't reach the BioNexus compute server. It may be waking up — wait 30 seconds and try again.", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.detail || body.error || `Something went wrong (${res.status}).`, res.status);
  return body as T;
}

export type Job<T> = { id: string; status: "queued" | "running" | "done" | "error"; progress: string; result: T | null; error: string; elapsed: number };

/** Poll a compute job until it finishes; calls onUpdate with progress messages. */
export async function waitForJob<T>(job: string, onUpdate: (j: Job<T>) => void, everyMs = 3000): Promise<T> {
  for (;;) {
    const j = await compute<Job<T>>(`jobs/${job}`);
    onUpdate(j);
    if (j.status === "done") return j.result as T;
    if (j.status === "error") throw new ApiError(j.error || "The analysis failed.", 500);
    await new Promise((r) => setTimeout(r, everyMs));
  }
}
