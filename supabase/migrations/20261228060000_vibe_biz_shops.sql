-- Vibe Biz as one shared city (Dec 28 2026). Additive only.
--
-- One row per business in /city (the ids in supabase/functions/vibe-biz/rules.ts).
-- Written and read only by the vibe-biz edge function (service role): RLS is
-- on with no policies, so owners' account ids never reach a browser. `state`
-- is the OwnedShop JSON (level, till clock, stars, insurance, name); `ver` is
-- bumped on every write and a write only lands on the version it read.

create table if not exists public.vibe_biz_shops (
  id text primary key,
  owner uuid,
  owner_name text,
  state jsonb,
  since timestamptz,
  tip_at timestamptz,
  ver integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists vibe_biz_shops_owner on public.vibe_biz_shops (owner);
alter table public.vibe_biz_shops enable row level security;

insert into public.vibe_biz_shops (id) values
  ('lemonade'), ('tacos'), ('boba'), ('dogspa'), ('hotdog'), ('gelato'), ('churros'), ('surf')
on conflict (id) do nothing;

-- The day's cap reads the caller's biz payouts back out of the ledger.
create index if not exists vibe_ledger_to_reason_at on public.vibe_ledger (to_kind, to_ref, reason, created_at desc);
