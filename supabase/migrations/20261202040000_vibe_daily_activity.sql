-- The Daily tab's activity log: what players did, one day at a time, and
-- still nobody in particular.
--
-- Same rule as world_stats: there is no table of players or sessions. A
-- browser adds +1s to a day's totals ("Dec 2, city, car_crash, +3") and
-- forgets them. Guest numbers come from a sequence; the device keeps its own
-- number, and the database only remembers how many were handed out each day,
-- never which number did what.

create table if not exists public.vibe_daily_counts (
  day        date not null,
  world_key  text not null check (world_key ~ '^[a-z0-9][a-z0-9-]{0,47}$'),
  event      text not null check (event ~ '^[a-z][a-z0-9_]{0,31}$'),
  n          bigint not null default 0,
  primary key (day, world_key, event)
);

alter table public.vibe_daily_counts enable row level security;
drop policy if exists "daily counts readable" on public.vibe_daily_counts;
create policy "daily counts readable" on public.vibe_daily_counts for select using (true);
grant select on public.vibe_daily_counts to anon, authenticated;

create sequence if not exists public.vibe_guest_seq start 1;

-- Add to today's totals. Events are an allowlist so a stranger with the anon
-- key can inflate a number but cannot invent new rows of text.
create or replace function public.vibe_count(p_world text, p_event text, p_n integer default 1)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k integer := greatest(0, least(coalesce(p_n, 1), 200));
begin
  if k = 0 then return; end if;
  if p_world is null or p_world !~ '^[a-z0-9][a-z0-9-]{0,47}$' then return; end if;
  if p_event is null or p_event not in (
    'visit', 'car_crash', 'car_explode', 'jet_crash', 'jet_splash', 'jet_landing', 'kart_race', 'wish'
  ) then return; end if;
  insert into public.vibe_daily_counts as c (day, world_key, event, n)
  values ((now() at time zone 'utc')::date, p_world, p_event, k)
  on conflict (day, world_key, event) do update set n = c.n + excluded.n;
end $$;

-- A new device's guest number. Also counts it as today's new guest.
create or replace function public.vibe_new_guest()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  g bigint := nextval('public.vibe_guest_seq');
begin
  insert into public.vibe_daily_counts as c (day, world_key, event, n)
  values ((now() at time zone 'utc')::date, 'verse', 'new_guest', 1)
  on conflict (day, world_key, event) do update set n = c.n + 1;
  insert into public.vibe_daily_counts as c (day, world_key, event, n)
  values ((now() at time zone 'utc')::date, 'verse', 'last_guest', g)
  on conflict (day, world_key, event) do update set n = greatest(c.n, excluded.n);
  return g;
end $$;

revoke all on function public.vibe_count(text, text, integer) from public;
revoke all on function public.vibe_new_guest() from public;
grant execute on function public.vibe_count(text, text, integer) to anon, authenticated;
grant execute on function public.vibe_new_guest() to anon, authenticated;

-- One short AI recap per day, written by the vibe-daily-report function.
create table if not exists public.vibe_daily_reports (
  day        date primary key,
  summary    text not null,
  model      text,
  created_at timestamptz not null default now()
);
alter table public.vibe_daily_reports enable row level security;
drop policy if exists "daily reports readable" on public.vibe_daily_reports;
create policy "daily reports readable" on public.vibe_daily_reports for select using (true);
grant select on public.vibe_daily_reports to anon, authenticated;
