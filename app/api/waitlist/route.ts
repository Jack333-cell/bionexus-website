import { NextResponse } from "next/server";

// Stores early-access sign-ups in Supabase (table: public.waitlist).
// Set SUPABASE_URL and SUPABASE_ANON_KEY in your hosting environment.
// See supabase/schema.sql for the table and insert-only security policy.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot: real users never fill this hidden field.
  if (body.website) return NextResponse.json({ ok: true });

  const name = String(body.name ?? "").trim().slice(0, 120);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
  const role = String(body.role ?? "").trim().slice(0, 60);
  const institution = String(body.institution ?? "").trim().slice(0, 200);

  if (!name || !EMAIL.test(email) || !role) {
    return NextResponse.json({ error: "Please enter your name, a valid email and your role." }, { status: 400 });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json(
      { error: "Sign-ups are not connected yet. Please check back soon." },
      { status: 503 },
    );
  }

  // New Supabase publishable keys (sb_publishable_…) go in the apikey header only;
  // legacy anon keys are JWTs and are also sent as a Bearer token.
  const headers: Record<string, string> = {
    apikey: key,
    "Content-Type": "application/json",
    Prefer: "return=minimal",
  };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;

  const res = await fetch(`${url}/rest/v1/waitlist`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name, email, role, institution: institution || null }),
  });

  if (res.status === 409) return NextResponse.json({ ok: true, already: true });
  if (!res.ok) {
    console.error("Supabase waitlist insert failed", res.status, await res.text());
    return NextResponse.json({ error: "Could not save your sign-up. Please try again." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
