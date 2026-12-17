-- 029 — Private clients: only admins see them and everything linked to them.
--
-- What it does
--   • Adds clients.is_private (off for every existing client, so nothing changes until an admin ticks it).
--   • When a client is private, staff can't see, search, add to or open anything linked to it:
--     the client, its projects, tickets + messages + ticket files, CRM deals + contacts + activity,
--     quotes/invoices + lines, extras, logins vault entries, websites + their fields/files/changes/photos,
--     remote sessions, time entries, tasks, calendar events, compliance items, project workflow + training,
--     and the client's portal users. The monthly and work-done reports refuse them too.
--   • Admins see everything, as before. The client's own portal users still see their own company.
--   • Only an admin can switch a client to private or back.
--
-- How it works
--   Postgres rules (RLS policies) are normally combined with OR. The ones added here are RESTRICTIVE,
--   which means they are combined with AND: a row must pass the existing rules AND this one.
--   So nothing that's already locked gets opened up; private rows just get an extra lock on top.
--   Functions that run with full rights (security definer) skip RLS, so the ones staff can call
--   are checked one by one at the bottom.
--
--   • "View as" for admins (section 6): pick staff, a staff member with a custom role (Finance, HR…),
--     or a client company. For up to an hour the database treats you exactly like that person,
--     so you see Work Hub the way they do. It switches itself off.
--
-- Safe to run: it only adds columns, helper functions and extra locks. No data is changed or deleted.
-- Paste the whole file into Supabase > SQL Editor and click Run, once.


-- =====================================================================
-- 1. The switch
-- =====================================================================

alter table public.clients add column if not exists is_private boolean not null default false;

comment on column public.clients.is_private is
  'Private client: only admins (and the client''s own portal users) can see it or anything linked to it.';

-- Only admins may turn privacy on or off. A staff member creating a client always gets a normal one.
create or replace function public.protect_client_privacy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_private := false;
    elsif new.is_private is distinct from old.is_private then
      raise exception 'Only an admin can make a client private or public';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_client_privacy() from public, anon, authenticated;

drop trigger if exists protect_client_privacy on public.clients;
create trigger protect_client_privacy before insert or update on public.clients
  for each row execute function public.protect_client_privacy();


-- =====================================================================
-- 2. Helper checks: "may the person logged in see things for this client / project / …?"
--    Security definer so they can look up the client even when the row itself is hidden.
--    Each returns true for: nothing linked (null), admins, the client's own portal users,
--    and anyone when the client is not private.
-- =====================================================================

-- Always answers true or false, never "unknown" (null): staff have no my_client_id(), and
-- "x = null" is unknown in SQL, which an IF statement would quietly treat as "not blocked".
create or replace function public.sees_client(p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_client is null
      or public.is_admin()
      or p_client is not distinct from public.my_client_id()
      or not coalesce((select c.is_private from public.clients c where c.id = p_client), false),
    false)
$$;

create or replace function public.sees_project(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_project is null
      or public.sees_client((select p.client_id from public.projects p where p.id = p_project))
$$;

create or replace function public.sees_ticket(p_ticket bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_ticket is null
      or public.sees_client((select t.client_id from public.tickets t where t.id = p_ticket))
$$;

create or replace function public.sees_deal(p_deal uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_deal is null
      or public.sees_client((select d.client_id from public.deals d where d.id = p_deal))
$$;

create or replace function public.sees_document(p_document uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_document is null
      or public.sees_client((select d.client_id from public.documents d where d.id = p_document))
$$;

create or replace function public.sees_site(p_site uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_site is null
      or public.sees_client((select s.client_id from public.sites s where s.id = p_site))
$$;

create or replace function public.sees_credential(p_credential uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_credential is null
      or exists (
        select 1 from public.credentials c
        where c.id = p_credential
          and public.sees_client(c.client_id)
          and public.sees_project(c.project_id)
      )
$$;

-- Storage folders are text (the first folder of the file path is the ticket or site id).
create or replace function public.sees_ticket_folder(p_folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_folder ~ '^[0-9]+$' and public.sees_ticket(p_folder::bigint), false)
$$;

create or replace function public.sees_site_folder(p_folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sites s
    where s.id::text = p_folder and public.sees_client(s.client_id)
  )
$$;

revoke all on function public.sees_client(uuid)           from public, anon;
revoke all on function public.sees_project(uuid)          from public, anon;
revoke all on function public.sees_ticket(bigint)         from public, anon;
revoke all on function public.sees_deal(uuid)             from public, anon;
revoke all on function public.sees_document(uuid)         from public, anon;
revoke all on function public.sees_site(uuid)             from public, anon;
revoke all on function public.sees_credential(uuid)       from public, anon;
revoke all on function public.sees_ticket_folder(text)    from public, anon;
revoke all on function public.sees_site_folder(text)      from public, anon;
grant execute on function public.sees_client(uuid)        to authenticated;
grant execute on function public.sees_project(uuid)       to authenticated;
grant execute on function public.sees_ticket(bigint)      to authenticated;
grant execute on function public.sees_deal(uuid)          to authenticated;
grant execute on function public.sees_document(uuid)      to authenticated;
grant execute on function public.sees_site(uuid)          to authenticated;
grant execute on function public.sees_credential(uuid)    to authenticated;
grant execute on function public.sees_ticket_folder(text) to authenticated;
grant execute on function public.sees_site_folder(text)   to authenticated;


-- =====================================================================
-- 3. The locks. One RESTRICTIVE policy per table (see "How it works" above).
--    "for all" = it applies to reading, adding, changing and deleting.
-- =====================================================================

-- The client itself
drop policy if exists "private clients: lock" on public.clients;
create policy "private clients: lock" on public.clients as restrictive for all to authenticated
  using (public.sees_client(id)) with check (public.sees_client(id));

-- Portal users who belong to a private client (staff can't see their names or emails)
drop policy if exists "private clients: lock" on public.profiles;
create policy "private clients: lock" on public.profiles as restrictive for all to authenticated
  using (id = auth.uid() or public.sees_client(client_id))
  with check (id = auth.uid() or public.sees_client(client_id));

-- Tables with a client (and maybe a project) on the row
drop policy if exists "private clients: lock" on public.projects;
create policy "private clients: lock" on public.projects as restrictive for all to authenticated
  using (public.sees_client(client_id)) with check (public.sees_client(client_id));

drop policy if exists "private clients: lock" on public.tickets;
create policy "private clients: lock" on public.tickets as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.deals;
create policy "private clients: lock" on public.deals as restrictive for all to authenticated
  using (public.sees_client(client_id)) with check (public.sees_client(client_id));

drop policy if exists "private clients: lock" on public.contacts;
create policy "private clients: lock" on public.contacts as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_deal(deal_id))
  with check (public.sees_client(client_id) and public.sees_deal(deal_id));

drop policy if exists "private clients: lock" on public.documents;
create policy "private clients: lock" on public.documents as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.extras;
create policy "private clients: lock" on public.extras as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.credentials;
create policy "private clients: lock" on public.credentials as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.sites;
create policy "private clients: lock" on public.sites as restrictive for all to authenticated
  using (public.sees_client(client_id)) with check (public.sees_client(client_id));

drop policy if exists "private clients: lock" on public.remote_sessions;
create policy "private clients: lock" on public.remote_sessions as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_ticket(ticket_id))
  with check (public.sees_client(client_id) and public.sees_ticket(ticket_id));

drop policy if exists "private clients: lock" on public.time_entries;
create policy "private clients: lock" on public.time_entries as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id) and public.sees_ticket(ticket_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id) and public.sees_ticket(ticket_id));

drop policy if exists "private clients: lock" on public.tasks;
create policy "private clients: lock" on public.tasks as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.events;
create policy "private clients: lock" on public.events as restrictive for all to authenticated
  using (public.sees_client(client_id)) with check (public.sees_client(client_id));

drop policy if exists "private clients: lock" on public.regulatory_requirements;
create policy "private clients: lock" on public.regulatory_requirements as restrictive for all to authenticated
  using (public.sees_client(client_id) and public.sees_project(project_id))
  with check (public.sees_client(client_id) and public.sees_project(project_id));

-- Tables linked through a parent row
drop policy if exists "private clients: lock" on public.ticket_messages;
create policy "private clients: lock" on public.ticket_messages as restrictive for all to authenticated
  using (public.sees_ticket(ticket_id)) with check (public.sees_ticket(ticket_id));

drop policy if exists "private clients: lock" on public.deal_activities;
create policy "private clients: lock" on public.deal_activities as restrictive for all to authenticated
  using (public.sees_deal(deal_id)) with check (public.sees_deal(deal_id));

drop policy if exists "private clients: lock" on public.deal_stage_history;
create policy "private clients: lock" on public.deal_stage_history as restrictive for all to authenticated
  using (public.sees_deal(deal_id)) with check (public.sees_deal(deal_id));

drop policy if exists "private clients: lock" on public.document_lines;
create policy "private clients: lock" on public.document_lines as restrictive for all to authenticated
  using (public.sees_document(document_id)) with check (public.sees_document(document_id));

drop policy if exists "private clients: lock" on public.workflow_steps;
create policy "private clients: lock" on public.workflow_steps as restrictive for all to authenticated
  using (public.sees_project(project_id)) with check (public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.training_sessions;
create policy "private clients: lock" on public.training_sessions as restrictive for all to authenticated
  using (public.sees_project(project_id)) with check (public.sees_project(project_id));

drop policy if exists "private clients: lock" on public.credential_views;
create policy "private clients: lock" on public.credential_views as restrictive for all to authenticated
  using (public.sees_credential(credential_id)) with check (public.sees_credential(credential_id));

drop policy if exists "private clients: lock" on public.site_fields;
create policy "private clients: lock" on public.site_fields as restrictive for all to authenticated
  using (public.sees_site(site_id)) with check (public.sees_site(site_id));

drop policy if exists "private clients: lock" on public.site_changes;
create policy "private clients: lock" on public.site_changes as restrictive for all to authenticated
  using (public.sees_site(site_id)) with check (public.sees_site(site_id));

drop policy if exists "private clients: lock" on public.site_files;
create policy "private clients: lock" on public.site_files as restrictive for all to authenticated
  using (public.sees_site(site_id)) with check (public.sees_site(site_id));

-- Uploaded files: ticket attachments and website photos/files.
-- Every other bucket passes straight through the first line.
drop policy if exists "private clients: lock" on storage.objects;
create policy "private clients: lock" on storage.objects as restrictive for all to authenticated
  using (
    bucket_id not in ('ticket-files', 'site-images', 'site-files')
    or (bucket_id = 'ticket-files' and public.sees_ticket_folder((storage.foldername(name))[1]))
    or (bucket_id in ('site-images', 'site-files') and public.sees_site_folder((storage.foldername(name))[1]))
  )
  with check (
    bucket_id not in ('ticket-files', 'site-images', 'site-files')
    or (bucket_id = 'ticket-files' and public.sees_ticket_folder((storage.foldername(name))[1]))
    or (bucket_id in ('site-images', 'site-files') and public.sees_site_folder((storage.foldername(name))[1]))
  );


-- =====================================================================
-- 4. Functions that run with full rights and that staff can call.
--    RLS doesn't apply inside them, so each gets the same check.
-- =====================================================================

-- Ticket files: staff could open any ticket's files before; now not a private client's.
create or replace function public.can_see_ticket(ticket_ref text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when ticket_ref !~ '^[0-9]+$' then false
    when public.is_staff() then public.sees_ticket(ticket_ref::bigint)
    else exists (
      select 1 from public.tickets t
      where t.id = ticket_ref::bigint and t.client_id = public.my_client_id()
    )
  end
$$;

-- The two client reports and the two logins-vault functions: the originals keep working exactly
-- as before, renamed with "_unchecked". The public names become small wrappers that check
-- privacy first, then call the original. Only the database itself can call the originals.

do $$
begin
  if to_regprocedure('public.client_month_report_unchecked(uuid, date)') is null then
    alter function public.client_month_report(uuid, date) rename to client_month_report_unchecked;
  end if;
  if to_regprocedure('public.client_work_report_unchecked(uuid, date, date)') is null then
    alter function public.client_work_report(uuid, date, date) rename to client_work_report_unchecked;
  end if;
  if to_regprocedure('public.credential_reveal_unchecked(uuid)') is null then
    alter function public.credential_reveal(uuid) rename to credential_reveal_unchecked;
  end if;
  if to_regprocedure('public.credential_save_unchecked(uuid, uuid, uuid, text, text, text, text, text, text)') is null then
    alter function public.credential_save(uuid, uuid, uuid, text, text, text, text, text, text)
      rename to credential_save_unchecked;
  end if;
end;
$$;

revoke all on function public.client_month_report_unchecked(uuid, date) from public, anon, authenticated;
revoke all on function public.client_work_report_unchecked(uuid, date, date) from public, anon, authenticated;
revoke all on function public.credential_reveal_unchecked(uuid) from public, anon, authenticated;
revoke all on function public.credential_save_unchecked(uuid, uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;

create or replace function public.client_month_report(p_client uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sees_client(p_client) then
    raise exception 'Not allowed';
  end if;
  return public.client_month_report_unchecked(p_client, p_month);
end;
$$;

create or replace function public.client_work_report(p_client uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sees_client(p_client) then
    raise exception 'Not allowed';
  end if;
  return public.client_work_report_unchecked(p_client, p_from, p_to);
end;
$$;

create or replace function public.credential_reveal(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.sees_credential(p_id) then
    raise exception 'Login not found';
  end if;
  return public.credential_reveal_unchecked(p_id);
end;
$$;

create or replace function public.credential_save(
  p_id uuid, p_client uuid, p_project uuid, p_label text, p_kind text, p_url text,
  p_username text, p_password text, p_notes text
)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not (public.sees_credential(p_id) and public.sees_client(p_client) and public.sees_project(p_project)) then
    raise exception 'Not allowed';
  end if;
  return public.credential_save_unchecked(
    p_id, p_client, p_project, p_label, p_kind, p_url, p_username, p_password, p_notes
  );
end;
$$;

revoke all on function public.client_month_report(uuid, date) from public, anon;
revoke all on function public.client_work_report(uuid, date, date) from public, anon;
revoke all on function public.credential_reveal(uuid) from public, anon;
revoke all on function public.credential_save(uuid, uuid, uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.client_month_report(uuid, date) to authenticated;
grant execute on function public.client_work_report(uuid, date, date) to authenticated;
grant execute on function public.credential_reveal(uuid) to authenticated;
grant execute on function public.credential_save(uuid, uuid, uuid, text, text, text, text, text, text) to authenticated;


-- =====================================================================
-- 5. For the admin screen: how much of a private client is hidden from staff.
--    Admin only. Used by the "Private" panel on the client page.
-- =====================================================================

create or replace function public.private_client_summary(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can see this';
  end if;
  return jsonb_build_object(
    'projects',    (select count(*) from public.projects    where client_id = p_client),
    'tickets',     (select count(*) from public.tickets     where client_id = p_client),
    'deals',       (select count(*) from public.deals       where client_id = p_client),
    'contacts',    (select count(*) from public.contacts    where client_id = p_client),
    'documents',   (select count(*) from public.documents   where client_id = p_client),
    'logins',      (select count(*) from public.credentials where client_id = p_client),
    'websites',    (select count(*) from public.sites       where client_id = p_client),
    'tasks',       (select count(*) from public.tasks       where client_id = p_client),
    'events',      (select count(*) from public.events      where client_id = p_client),
    'time_hours',  (select coalesce(round(sum(t.minutes) / 60.0, 1), 0)
                    from public.time_entries t where t.client_id = p_client),
    'portal_users',(select count(*) from public.profiles    where client_id = p_client)
  );
end;
$$;
revoke all on function public.private_client_summary(uuid) from public, anon;
grant execute on function public.private_client_summary(uuid) to authenticated;


-- =====================================================================
-- 6. "View as": an admin can ask the database to treat them as someone else for a while:
--    plain staff, staff with a custom role, or a portal user of one client company.
--    is_admin(), is_staff(), my_client_id() and can() (used by every rule) then answer as that
--    person would, so the admin sees exactly what they see. It ends by itself at preview_until.
--    Only the admin's own login is affected. Anything changed while viewing is a real change.
-- =====================================================================

alter table public.profiles add column if not exists preview_until     timestamptz;
alter table public.profiles add column if not exists preview_role      public.app_role;
-- Plain ids on purpose, not foreign keys: a second link from profiles to roles/clients would make the
-- app's existing lookups (profiles → roles, profiles → clients) ambiguous. set_view_as() checks them.
alter table public.profiles add column if not exists preview_role_id   uuid;
alter table public.profiles add column if not exists preview_client_id uuid;

comment on column public.profiles.preview_until is
  'Admin "View as": until this time the database treats this admin as preview_role (+ preview_role_id / preview_client_id).';

-- The logged-in admin's active "View as", if any (null for everyone else).
create or replace function public.active_preview()
returns table (preview_role public.app_role, preview_role_id uuid, preview_client_id uuid)
language sql stable security definer set search_path = ''
as $$
  select p.preview_role, p.preview_role_id, p.preview_client_id
  from public.profiles p
  where p.id = auth.uid() and p.role = 'admin'
    and p.preview_until > now() and p.preview_role is not null
$$;
revoke all on function public.active_preview() from public, anon, authenticated;

-- The four role helpers: same answers as before, unless an admin is viewing as someone.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
     and not exists (select 1 from public.active_preview())
$$;

create or replace function public.is_staff()   -- true for admin AND staff
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.active_preview())
      then (select v.preview_role in ('admin', 'staff') from public.active_preview() v)
    else coalesce((select role in ('admin', 'staff') from public.profiles where id = auth.uid()), false)
  end
$$;

create or replace function public.my_client_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.active_preview())
      then (select case when v.preview_role = 'client' then v.preview_client_id end from public.active_preview() v)
    else (select client_id from public.profiles where id = auth.uid() and role = 'client')
  end
$$;

create or replace function public.can(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or exists (   -- real staff with a custom role (as in 013)
        select 1 from public.profiles p join public.roles r on r.id = p.role_id
        where p.id = auth.uid() and p.role = 'staff' and p_permission = any (r.permissions))
      or exists (   -- an admin viewing as staff with a custom role
        select 1 from public.active_preview() v join public.roles r on r.id = v.preview_role_id
        where v.preview_role = 'staff' and p_permission = any (r.permissions))
$$;

-- Start or stop "View as". Only real admins (checks the role column itself, because is_admin()
-- says no while viewing, and an admin must always be able to switch back).
--   p_role: 'staff' or 'client' to start, null to stop
--   p_role_id: custom role for staff (optional);  p_client: the company, required for 'client'
create or replace function public.set_view_as(p_role text, p_role_id uuid, p_client uuid, p_minutes int default 60)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  until timestamptz;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Only an admin can use View as';
  end if;

  if p_role is null then
    update public.profiles
       set preview_until = null, preview_role = null, preview_role_id = null, preview_client_id = null
     where id = auth.uid();
    return null;
  end if;

  if p_role not in ('staff', 'client') then
    raise exception 'View as staff or as a client';
  end if;
  if p_role = 'client' and not exists (select 1 from public.clients where id = p_client) then
    raise exception 'Pick the client company to view as';
  end if;
  if p_role = 'staff' and p_role_id is not null and not exists (select 1 from public.roles where id = p_role_id) then
    raise exception 'That custom role no longer exists';
  end if;

  until := now() + make_interval(mins => greatest(5, least(coalesce(p_minutes, 60), 60)));
  update public.profiles
     set preview_until = until,
         preview_role = p_role::public.app_role,
         preview_role_id = case when p_role = 'staff' then p_role_id end,
         preview_client_id = case when p_role = 'client' then p_client end
   where id = auth.uid();
  return until;
end;
$$;
revoke all on function public.set_view_as(text, uuid, uuid, int) from public, anon;
grant execute on function public.set_view_as(text, uuid, uuid, int) to authenticated;

-- For the app: what the logged-in admin is viewing as right now, with names for the banner.
-- Empty for everyone else, and once the time is up.
create or replace function public.my_view_as()
returns table (until timestamptz, role public.app_role, role_name text, permissions text[], client_id uuid, client_name text)
language sql stable security definer set search_path = ''
as $$
  select p.preview_until, p.preview_role, r.name, coalesce(r.permissions, '{}'), c.id, c.name
  from public.profiles p
  left join public.roles r on r.id = p.preview_role_id
  left join public.clients c on c.id = p.preview_client_id
  where p.id = auth.uid() and p.role = 'admin'
    and p.preview_until > now() and p.preview_role is not null
$$;
revoke all on function public.my_view_as() from public, anon;
grant execute on function public.my_view_as() to authenticated;
