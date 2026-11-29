-- 020 — Keep access status on the profile so HR and assignment lists agree.
-- Never delete the profile or its historical work when blocking a login.
alter table public.profiles add column access_blocked_until timestamptz;
update public.profiles p set access_blocked_until=u.banned_until from auth.users u where u.id=p.id;

create or replace function public.sync_profile_access_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set access_blocked_until=new.banned_until where id=new.id;
  return null;
end;
$$;
revoke all on function public.sync_profile_access_status() from public,anon,authenticated;
create trigger sync_profile_access_status after update of banned_until on auth.users
  for each row execute function public.sync_profile_access_status();

create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.client_id is distinct from old.client_id
      or new.email is distinct from old.email or new.role_id is distinct from old.role_id
      or new.access_blocked_until is distinct from old.access_blocked_until then
      raise exception 'Only an admin can change role, company, email or access status';
    end if;
  end if;
  return new;
end;
$$;
