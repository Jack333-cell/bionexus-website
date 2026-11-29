"use client";

import Link from "next/link";
import { useState } from "react";

const roles = [
  "Undergraduate student",
  "MSc student",
  "PhD researcher",
  "Lecturer",
  "Research laboratory",
  "Biotechnology company",
  "Other",
];

export default function WaitlistForm() {
  const [state, setState] = useState<{ kind: "idle" | "sending" | "ok" | "err"; msg: string }>({ kind: "idle", msg: "" });

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setState({ kind: "sending", msg: "Sending…" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
      form.reset();
      setState({ kind: "ok", msg: "You're on the list — we'll email you when early access opens." });
    } catch (err) {
      setState({ kind: "err", msg: (err as Error).message });
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <input name="name" placeholder="Full name" required maxLength={120} />
      <input name="email" type="email" placeholder="Email address" required maxLength={200} />
      <select name="role" defaultValue="" required>
        <option value="" disabled>I am a…</option>
        {roles.map((r) => <option key={r}>{r}</option>)}
      </select>
      <input name="institution" placeholder="University / organisation (optional)" maxLength={200} />
      {/* honeypot field for bots */}
      <input name="website" tabIndex={-1} autoComplete="off" style={{ display: "none" }} />
      <p className="consent">
        By joining you agree to receive BioNexus updates and to our <Link href="/privacy">Privacy Policy</Link>.
        You can ask to be removed at any time.
      </p>
      <button className="btn btn-primary" disabled={state.kind === "sending"} type="submit">
        {state.kind === "sending" ? "Joining…" : "Join early access"}
      </button>
      <div className={`msg ${state.kind === "ok" ? "ok" : state.kind === "err" ? "err" : ""}`} role="status">
        {state.kind !== "idle" && state.kind !== "sending" ? state.msg : ""}
      </div>
    </form>
  );
}
