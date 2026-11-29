-- BioNexus — Supabase schema for the website's early-access list.
-- Run in Supabase → SQL Editor.

create table if not exists public.waitlist (
  id          bigint generated always as identity primary key,
  name        text not null check (char_length(name) between 1 and 120),
  email       text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text not null check (char_length(role) <= 60),
  institution text check (char_length(institution) <= 200),
  created_at  timestamptz not null default now()
);

alter table public.waitlist enable row level security;

-- New Supabase projects may not expose tables to the Data API automatically.
-- The website only needs to INSERT; it never reads the list.
grant usage on schema public to anon;
grant insert on public.waitlist to anon;

-- The website (anon key) may only INSERT. Nobody can read the list with the anon key;
-- view sign-ups in the Supabase dashboard (Table Editor).
drop policy if exists "anon can join waitlist" on public.waitlist;
create policy "anon can join waitlist"
  on public.waitlist for insert
  to anon
  with check (true);


-- ---------------------------------------------------------------------------
-- Feedback from the website and app (insert-only for the public site)
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  kind        text not null check (char_length(kind) <= 40),
  feature     text not null default 'General' check (char_length(feature) <= 40),
  rating      smallint check (rating between 1 and 5),
  message     text not null check (char_length(message) between 5 and 4000),
  email       text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source      text not null default 'website' check (source in ('website', 'app'))
);

alter table public.feedback enable row level security;
grant insert on public.feedback to anon;
drop policy if exists "anon can send feedback" on public.feedback;
create policy "anon can send feedback" on public.feedback for insert to anon with check (true);
