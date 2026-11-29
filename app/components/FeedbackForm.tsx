"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export const FEEDBACK_TYPES = ["Bug", "Feature request", "Something was confusing", "Praise", "Privacy request", "Other"];
export const FEEDBACK_AREAS = [
  "General", "DNA analysis", "Protein analysis", "Paper assistant", "AI research assistant",
  "Report generator", "Website", "Other",
];

export default function FeedbackForm() {
  const params = useSearchParams();
  const initialType = FEEDBACK_TYPES.includes(params.get("type") || "") ? params.get("type")! : "";
  const [rating, setRating] = useState(0);
  const [state, setState] = useState<{ kind: "idle" | "sending" | "ok" | "err"; msg: string }>({ kind: "idle", msg: "" });

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = { ...Object.fromEntries(new FormData(form).entries()), rating, source: params.get("from") || "website" };
    setState({ kind: "sending", msg: "" });
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
      form.reset();
      setRating(0);
      setState({ kind: "ok", msg: "Thank you! Your feedback has been received." });
    } catch (err) {
      setState({ kind: "err", msg: (err as Error).message });
    }
  }

  if (state.kind === "ok") {
    return (
      <div>
        <h3 style={{ marginTop: 0 }}>Thank you! 🙏</h3>
        <p>Your feedback has been received. If you left an email, we may reply.</p>
        <button className="btn btn-outline" onClick={() => setState({ kind: "idle", msg: "" })}>Send more feedback</button>
      </div>
    );
  }

  return (
    <form className="form form-light" onSubmit={submit}>
      <label>
        What kind of feedback?
        <select name="kind" defaultValue={initialType} required>
          <option value="" disabled>Choose one…</option>
          {FEEDBACK_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label>
        Which part of BioNexus?
        <select name="feature" defaultValue="General">
          {FEEDBACK_AREAS.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <fieldset className="rating">
        <legend>How useful is BioNexus for you so far? (optional)</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <button type="button" key={n} aria-pressed={rating === n} className={rating >= n ? "on" : ""}
            onClick={() => setRating(rating === n ? 0 : n)} aria-label={`${n} out of 5`}>★</button>
        ))}
      </fieldset>
      <label>
        Your message
        <textarea name="message" required minLength={5} maxLength={4000} rows={6}
          placeholder="What happened, what you expected, or what you'd love BioNexus to do…" />
      </label>
      <label>
        Email (optional — only if you'd like a reply)
        <input name="email" type="email" maxLength={200} placeholder="you@university.edu" />
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" style={{ display: "none" }} />
      <p className="small" style={{ margin: 0 }}>
        Please don&apos;t include patient or confidential data. See our <Link href="/privacy">Privacy Policy</Link>.
      </p>
      <button className="btn btn-primary" type="submit" disabled={state.kind === "sending"}>
        {state.kind === "sending" ? "Sending…" : "Send feedback"}
      </button>
      {state.kind === "err" && <div className="msg err" role="status">{state.msg}</div>}
    </form>
  );
}
