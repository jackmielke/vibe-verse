-- Build mode builders: people an admin has trusted to vibe code the Vibe Verse
-- without being admins. Read and written only by the vibe-build function
-- (service role); RLS on with no policies keeps it closed to clients.
create table if not exists public.vibe_builders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.vibe_builders enable row level security;
