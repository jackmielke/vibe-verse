-- Gate for the vibey-x edge function. The key itself lives in vault as
-- 'vibey_x_gate' (created with vault.create_secret, never in the repo).
create or replace function public.vibey_x_gate_ok(k text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(k) >= 24, false) and exists (
    select 1 from vault.decrypted_secrets
    where name = 'vibey_x_gate' and decrypted_secret = k
  );
$$;
