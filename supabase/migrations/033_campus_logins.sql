-- =====================================================================
-- 033 — Campus logins (a portal per campus)
--
-- Why: each campus (e.g. The Leadership College's junior campus) has a
-- secretary who logs in to the client portal and raises requests for
-- that campus. The team picks them up in Work Hub.
--
-- What this does:
--   • profiles.campus_id — links a client login to one campus.
--     Admins set it on Team & settings. Empty = whole company (sees every
--     campus, like before).
--   • A login linked to a campus:
--       - only sees that campus's tickets (and their replies) in the portal;
--       - every ticket they raise is tagged with their campus automatically.
--   • Only an admin can change someone's campus (added to the existing
--     protection on role, company and email).
--   • If a person's company changes, their campus is cleared.
--
-- Needs migration 032 (campuses) first.
-- Safe to run: it ADDS a column, functions and a trigger, and replaces
-- the "client reads own tickets" rule with the same rule plus the campus
-- check. Nothing is deleted. Run it once.
-- =====================================================================

alter table public.profiles
  add column if not exists campus_id uuid references public.campuses (id) on delete set null;

-- ---------- Whose campus am I? (null = whole company, or not a client) ----------
create or replace function public.my_campus_id()
returns uuid
language sql stable security definer set search_path = ''
as $$ select campus_id from public.profiles where id = auth.uid() and role = 'client' $$;

revoke all on function public.my_campus_id() from public, anon;
grant execute on function public.my_campus_id() to authenticated;

-- ---------- Only admins change role, company, campus, email or access ----------
-- (same as migration 020, with campus_id added)
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.client_id is distinct from old.client_id
      or new.campus_id is distinct from old.campus_id
      or new.email is distinct from old.email or new.role_id is distinct from old.role_id
      or new.access_blocked_until is distinct from old.access_blocked_until then
      raise exception 'Only an admin can change role, company, campus, email or access status';
    end if;
  end if;
  return new;
end;
$$;

-- ---------- A person's campus must belong to their company ----------
create or replace function public.profile_campus_matches_client()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.campus_id is not null and (
    new.role <> 'client' or not exists (
      select 1 from public.campuses c where c.id = new.campus_id and c.client_id = new.client_id
    )
  ) then
    if tg_op = 'UPDATE' and (new.client_id is distinct from old.client_id or new.role is distinct from old.role) then
      new.campus_id := null;          -- company or role changed: drop the old campus
    else
      raise exception 'That campus belongs to a different company.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_campus_check on public.profiles;
create trigger profiles_campus_check
  before insert or update of campus_id, client_id, role on public.profiles
  for each row execute function public.profile_campus_matches_client();

-- ---------- Campus logins only see their own campus's tickets ----------
-- Ticket replies follow automatically: their rules look the ticket up, and this rule applies there too.
drop policy if exists "tickets: client reads own" on public.tickets;
create policy "tickets: client reads own" on public.tickets for select to authenticated
  using (
    client_id = public.my_client_id()
    and (public.my_campus_id() is null or campus_id = public.my_campus_id())
  );

-- ---------- Tickets raised by a campus login get their campus ----------
-- Named "tickets_a_…" so it runs before tickets_campus_check (triggers run in name order).
create or replace function public.ticket_campus_from_login()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not public.is_staff() and public.my_campus_id() is not null then
    new.campus_id := public.my_campus_id();
  end if;
  return new;
end;
$$;

drop trigger if exists tickets_a_campus_from_login on public.tickets;
create trigger tickets_a_campus_from_login
  before insert on public.tickets
  for each row execute function public.ticket_campus_from_login();
