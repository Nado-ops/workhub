-- =====================================================================
-- 037: Archive a client
-- Run this once in the Supabase SQL Editor (after 036). Safe to run again. Nothing is deleted.
--
--   clients.archived_at   empty = a current client; a date = archived on that day.
--
-- An archived client leaves the client list and its projects leave the Projects page,
-- but every record is kept and an admin can bring them back at any time.
-- Only admins can archive or bring back a client.
-- =====================================================================

alter table public.clients add column if not exists archived_at timestamptz;

create or replace function public.protect_client_archive()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and new.archived_at is distinct from (case when tg_op = 'UPDATE' then old.archived_at else null end) then
    raise exception 'Only an admin can archive a client or bring one back';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_client_archive() from public, anon, authenticated;

drop trigger if exists clients_protect_archive on public.clients;
create trigger clients_protect_archive
  before insert or update of archived_at on public.clients
  for each row execute function public.protect_client_archive();

-- Tell the app about the new column straight away
notify pgrst, 'reload schema';
