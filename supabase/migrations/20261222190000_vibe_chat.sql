-- Vibe Chat (Jack, Dec 22 2026): a lobby everybody shares and direct
-- messages between two accounts, made only of chosen words
-- (supabase/functions/vibe-chat/words.ts). Additive only.
--
-- Messages are written only by the vibe-chat edge function (service role),
-- which checks every word against the board. Reading goes straight from the
-- browser under RLS: the lobby is public, a DM only to its two people.

create table if not exists public.vibe_chat_messages (
  id bigint generated always as identity primary key,
  room text not null,                -- 'lobby' or 'dm:<uuid>:<uuid>' (sorted)
  sender uuid not null,              -- auth user id
  sender_name text not null,
  sender_char text,                  -- character id, for the face
  words text[] not null,
  created_at timestamptz not null default now()
);
create index if not exists vibe_chat_messages_room_id on public.vibe_chat_messages (room, id desc);
create index if not exists vibe_chat_messages_sender_at on public.vibe_chat_messages (sender, created_at desc);
alter table public.vibe_chat_messages enable row level security;

create policy "vibe chat lobby is public" on public.vibe_chat_messages
  for select using (room = 'lobby');
create policy "vibe chat dm is for its two people" on public.vibe_chat_messages
  for select to authenticated using (
    room like 'dm:%' and (
      split_part(room, ':', 2) = auth.uid()::text or split_part(room, ':', 3) = auth.uid()::text
    )
  );

-- How far each person has read each conversation (drives the unread dot).
create table if not exists public.vibe_chat_reads (
  user_id uuid not null,
  room text not null,
  last_read bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, room)
);
alter table public.vibe_chat_reads enable row level security;
create policy "vibe chat reads own select" on public.vibe_chat_reads
  for select to authenticated using (user_id = auth.uid());
create policy "vibe chat reads own insert" on public.vibe_chat_reads
  for insert to authenticated with check (user_id = auth.uid());
create policy "vibe chat reads own update" on public.vibe_chat_reads
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Email alerts (off by default) and who you have blocked.
create table if not exists public.vibe_chat_prefs (
  user_id uuid primary key,
  email_on boolean not null default false,
  blocked uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.vibe_chat_prefs enable row level security;
create policy "vibe chat prefs own select" on public.vibe_chat_prefs
  for select to authenticated using (user_id = auth.uid());
create policy "vibe chat prefs own insert" on public.vibe_chat_prefs
  for insert to authenticated with check (user_id = auth.uid());
create policy "vibe chat prefs own update" on public.vibe_chat_prefs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- When the function last emailed somebody about a conversation (one email
-- per conversation per 15 minutes). Service role only: RLS on, no policies.
create table if not exists public.vibe_chat_emails (
  recipient uuid not null,
  room text not null,
  sent_at timestamptz not null default now(),
  primary key (recipient, room)
);
alter table public.vibe_chat_emails enable row level security;

alter publication supabase_realtime add table public.vibe_chat_messages;
