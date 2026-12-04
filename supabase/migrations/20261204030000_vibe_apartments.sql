-- Vibe Lofts: everybody's apartment, saved so it follows you and friends see
-- the latest decor even while you are out. Additive only.
--
-- An apartment is identified by a random id minted on the device, and owned by
-- whoever holds its secret key: the first save stores sha256(key), later saves
-- must show the same key. The same capability pattern as the Wizard's device
-- ids, so nobody needs an account to have a home. Reading is public, because an
-- apartment is meant to be visited; the data is sanitised again by every client.

create table if not exists public.vibe_apartments (
  id text primary key check (id ~ '^[a-z0-9]{6,16}$'),
  key_hash text not null,
  name text not null default 'My Loft',
  data jsonb not null,
  owner_user uuid,
  visits integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.vibe_apartments enable row level security;

create policy "vibe_apartments readable by anyone"
  on public.vibe_apartments for select
  to anon, authenticated
  using (true);

-- Writes go through this function only (no insert/update policies exist).
create or replace function public.vibe_apartment_save(p_id text, p_key text, p_name text, p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  h text := encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  existing text;
begin
  if p_id !~ '^[a-z0-9]{6,16}$' or length(coalesce(p_key, '')) < 16 then
    return false;
  end if;
  if pg_column_size(p_data) > 32768 or jsonb_typeof(p_data) <> 'object' then
    return false;
  end if;
  select key_hash into existing from public.vibe_apartments where id = p_id for update;
  if existing is null then
    insert into public.vibe_apartments (id, key_hash, name, data, owner_user)
    values (p_id, h, left(coalesce(p_name, 'My Loft'), 32), p_data, auth.uid());
    return true;
  end if;
  if existing <> h then
    return false;
  end if;
  update public.vibe_apartments
     set data = p_data,
         name = left(coalesce(p_name, name), 32),
         owner_user = coalesce(owner_user, auth.uid()),
         updated_at = now()
   where id = p_id;
  return true;
end;
$$;

grant execute on function public.vibe_apartment_save(text, text, text, jsonb) to anon, authenticated;
