-- =====================================================================
-- 034 — Private clients (only the admin sees them)
--
-- Why: Nadeem also uses Work Hub for his own clients (e.g. MBM). The team
-- must not see those, but they must keep seeing the group's own entities
-- (TOGI, The Leadership College …) because they work on them.
--
-- What this does:
--   • clients.is_private — the "Private (only me)" tickbox on the Clients page.
--   • can_see_client(id) — true for admins, for that client's own logins,
--     and for everyone else only when the client is NOT private.
--   • A "hide private clients" rule on the clients table and on EVERY table
--     that points at a client (client_id), a project (project_id) or a ticket
--     (ticket_id): tickets, replies, projects, contacts, campuses, tasks,
--     deals, documents, remote sessions, time, logins vault, websites …
--     The rule is added in addition to the existing rules (RESTRICTIVE), so it
--     can only ever hide more, never show more.
--   • Only an admin can tick or untick Private.
--
-- New tables added later that have client_id / project_id / ticket_id:
-- run the loop at the bottom again (it's safe to re-run this whole file).
--
-- Safe to run more than once. Nothing is deleted.
-- =====================================================================

alter table public.clients add column if not exists is_private boolean not null default false;

-- ---------- Who may see this client? ----------
create or replace function public.can_see_client(p_client uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_client is null
      or public.is_admin()
      or p_client = public.my_client_id()
      or not coalesce((select c.is_private from public.clients c where c.id = p_client), false)
$$;

revoke all on function public.can_see_client(uuid) from public, anon;
grant execute on function public.can_see_client(uuid) to authenticated;

-- ---------- Only admins change Private ----------
create or replace function public.protect_client_private()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and new.is_private is distinct from (case when tg_op = 'UPDATE' then old.is_private else false end) then
    raise exception 'Only an admin can make a client private or shared';
  end if;
  return new;
end;
$$;

drop trigger if exists clients_protect_private on public.clients;
create trigger clients_protect_private
  before insert or update of is_private on public.clients
  for each row execute function public.protect_client_private();

-- ---------- The clients table itself ----------
drop policy if exists "private clients: hide" on public.clients;
create policy "private clients: hide" on public.clients
  as restrictive for all to authenticated
  using (public.can_see_client(id))
  with check (public.can_see_client(id));

-- ---------- Every table that points at a client, project or ticket ----------
do $$
declare
  t record;
begin
  -- client_id → hide rows of private clients
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'client_id' and c.data_type = 'uuid'
      and c.table_name <> 'clients'
  loop
    execute format('drop policy if exists "private clients: hide" on public.%I', t.table_name);
    execute format(
      'create policy "private clients: hide" on public.%I as restrictive for all to authenticated
         using (public.can_see_client(client_id)) with check (public.can_see_client(client_id))',
      t.table_name);
  end loop;

  -- project_id → hide rows of projects you can't see (the projects rules decide)
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'project_id' and c.data_type = 'uuid'
      and c.table_name <> 'projects'
  loop
    execute format('drop policy if exists "private clients: hide project" on public.%I', t.table_name);
    execute format(
      'create policy "private clients: hide project" on public.%I as restrictive for all to authenticated
         using (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
         with check (project_id is null or exists (select 1 from public.projects p where p.id = project_id))',
      t.table_name);
  end loop;

  -- ticket_id → hide rows of tickets you can't see (the tickets rules decide)
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'ticket_id'
      and c.data_type in ('bigint', 'integer')
      and c.table_name <> 'tickets'
  loop
    execute format('drop policy if exists "private clients: hide ticket" on public.%I', t.table_name);
    execute format(
      'create policy "private clients: hide ticket" on public.%I as restrictive for all to authenticated
         using (ticket_id is null or exists (select 1 from public.tickets k where k.id = ticket_id))
         with check (ticket_id is null or exists (select 1 from public.tickets k where k.id = ticket_id))',
      t.table_name);
  end loop;
end;
$$;
