# BioNexus — website

Marketing website for **BioNexus**, an AI startup building a web platform that helps biotechnology
students, researchers, lecturers and laboratories analyse biological data, interpret results and
understand scientific literature.

> **Core principle:** scientific software (Biopython, NCBI, SciPy) produces every number.
> The AI model (Gemini) only *explains* results it is given. Every output is labelled
> **Computed · validated**, **Database**, or **AI explanation**.

Founder: Jack Odoyo Otieno

**Live site:** https://bionexus-website.vercel.app

## What's in this phase (website first)

| Page | What it does |
|---|---|
| `/` | Landing page: principle, 8 features, 6-step pipeline, audience, stack, pricing, roadmap, FAQ, early-access form |
| `/features` | Detail for every feature, with the engine behind its numbers |
| `/demo` | **Live DNA demo** — GC content, base composition, Tm (oligos), reverse complement, longest ORF; runs in the browser |
| `/about` | Mission, how it's built, founder, responsible use |
| `/api/waitlist` | Saves early-access sign-ups to Supabase |

The demo's calculations (`app/lib/sequence.mjs`) are unit-tested and cross-checked against Biopython.

## Run locally

```bash
npm install
cp .env.example .env.local   # then fill in values
npm run dev                  # http://localhost:3000
npm test                     # sequence-analysis unit tests
npm run build                # production build
```

## Go live (free)

1. **Supabase** (free): create a project → SQL Editor → run `supabase/schema.sql`.
   Copy the Project URL and anon key from Project Settings → API.
2. **GitHub:** push this folder to a repository (e.g. `bionexus-website`).
3. **Vercel** (free): Import the GitHub repo → add env vars `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` (and `NEXT_PUBLIC_CONTACT_EMAIL` if you have one) → Deploy.
4. Optional: buy a domain and connect it in Vercel → Domains.

View sign-ups in Supabase → Table Editor → `waitlist`.

## Editing content

- Text for features, pipeline, audience, stack and FAQ: `app/lib/content.ts`
- Site name, tagline, contact email, founder: `app/lib/site.ts`
- Colours and layout: `app/globals.css` (brand tokens at the top)

## Roadmap

1. **Now — website & demo** (this repo)
2. **Analysis app beta** — Streamlit + Biopython: DNA, protein, PubMed paper assistant, Gemini explanations
3. **Data workflows** — NCBI BLAST, gene expression statistics (SciPy/statsmodels; DESeq2-style for counts), Plotly charts, PDF reports
4. **Teams & paid tiers** — Supabase auth, saved projects, lab workspaces, paid/private AI models

## Ownership

© BioNexus. All rights reserved. External services (Gemini, NCBI, Supabase, Vercel) provide
selected capabilities under their own terms; BioNexus owns this application code.
