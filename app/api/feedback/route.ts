import { NextResponse } from "next/server";

// Stores feedback in Supabase (table: public.feedback). Uses the same SUPABASE_URL /
// SUPABASE_ANON_KEY as the waitlist. See supabase/schema.sql.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KINDS = ["Bug", "Feature request", "Something was confusing", "Praise", "Privacy request", "Other"];
const AREAS = ["General", "DNA analysis", "Protein analysis", "Paper assistant", "AI research assistant",
  "Report generator", "Website", "Other"];

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.website) return NextResponse.json({ ok: true }); // honeypot

  const kind = String(body.kind ?? "");
  const feature = AREAS.includes(String(body.feature)) ? String(body.feature) : "General";
  const message = String(body.message ?? "").trim().slice(0, 4000);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
  const ratingNum = Number(body.rating);
  const rating = Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? ratingNum : null;
  const source = ["app", "website"].includes(String(body.source)) ? String(body.source) : "website";

  if (!KINDS.includes(kind)) return NextResponse.json({ error: "Please choose a feedback type." }, { status: 400 });
  if (message.length < 5) return NextResponse.json({ error: "Please write a short message." }, { status: 400 });
  if (email && !EMAIL.test(email)) return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
  if (kind === "Privacy request" && !email)
    return NextResponse.json({ error: "Please add your email so we can respond to your privacy request." }, { status: 400 });

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: "Feedback is not connected yet." }, { status: 503 });

  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;

  const res = await fetch(`${url}/rest/v1/feedback`, {
    method: "POST",
    headers,
    body: JSON.stringify({ kind, feature, rating, message, email: email || null, source }),
  });
  if (!res.ok) {
    console.error("Supabase feedback insert failed", res.status, await res.text());
    return NextResponse.json({ error: "Could not send your feedback. Please try again." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
