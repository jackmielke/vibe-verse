-- The Unknown's idea stars (Life Star museum, Dec 25 2026). Additive only.
--
-- An idea is four word ids from supabase/functions/vibe-stars/ideas.ts,
-- never free text, so a stranger's star is safe to show everybody. Written
-- and read only by the vibe-stars edge function (service role): RLS is on
-- with no policies, so device hashes and account ids never reach a browser.

create table if not exists public.vibe_idea_stars (
  id bigint generated always as identity primary key,
  words text[] not null,
  account uuid,                 -- auth user id, when signed in
  device text,                  -- sha-256 of the device key, for the daily cap
  name text,                    -- display name at the time, when signed in
  created_at timestamptz not null default now()
);
create index if not exists vibe_idea_stars_recent on public.vibe_idea_stars (id desc);
create index if not exists vibe_idea_stars_device_at on public.vibe_idea_stars (device, created_at desc);
create index if not exists vibe_idea_stars_account_at on public.vibe_idea_stars (account, created_at desc);
alter table public.vibe_idea_stars enable row level security;
