-- =====================================================================
-- 041: A safety net for deleting projects
-- Run this once in the Supabase SQL Editor. Safe to run again.
--
-- "Delete" now moves a project to a Deleted projects list, with everything in it.
--   Team:   can move a project to the list.
--   Admins: can bring it back, or delete it for good.
-- Tickets, tasks, quotes and invoices linked to it stay where they are.
-- =====================================================================

alter table public.projects
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references public.profiles (id) on delete set null;

-- ---------- 1. Records that only POINT at a project must not disappear with it ----------
-- (034 hid them whenever the project itself could not be seen)
create or replace function public.can_see_project(p_project uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_project is null
      or exists (select 1 from public.projects p where p.id = p_project and public.can_see_client(p.client_id))
$$;
revoke all on function public.can_see_project(uuid) from public, anon;
grant execute on function public.can_see_project(uuid) to authenticated;

do $$
declare t record;
begin
  for t in
    select c.conrelid::regclass as tbl
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.projects'::regclass
      and c.confdeltype = 'n'                    -- "on delete set null" = only points at a project
      and a.attname = 'project_id'
  loop
    execute format('drop policy if exists "private clients: hide project" on %s', t.tbl);
    execute format(
      'create policy "private clients: hide project" on %s as restrictive for all to authenticated
         using (public.can_see_project(project_id)) with check (public.can_see_project(project_id))', t.tbl);
  end loop;
end $$;

-- ---------- 2. Deleted projects are hidden everywhere, and the app can't delete one directly ----------
drop policy if exists "deleted projects: hide" on public.projects;
create policy "deleted projects: hide" on public.projects
  as restrictive for select to authenticated using (deleted_at is null);

drop policy if exists "deleted projects: no direct delete" on public.projects;
create policy "deleted projects: no direct delete" on public.projects
  as restrictive for delete to authenticated using (false);

-- ---------- 3. The only ways in and out of the list ----------
create or replace function public.bin_project(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.projects set deleted_at = now(), deleted_by = auth.uid()
  where id = p_id and deleted_at is null and public.is_staff() and public.can_see_client(client_id);
  if not found then raise exception 'That project could not be deleted'; end if;
end $$;

create or replace function public.restore_project(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() is not true then raise exception 'Only an admin can bring a project back'; end if;
  update public.projects set deleted_at = null, deleted_by = null where id = p_id;
end $$;

create or replace function public.purge_project(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() is not true then raise exception 'Only an admin can delete a project for good'; end if;
  -- It must be in the list first, so nothing can be wiped in one step
  delete from public.projects where id = p_id and deleted_at is not null;
  if not found then raise exception 'That project is not in Deleted projects'; end if;
end $$;

create or replace function public.deleted_projects()
returns table (id uuid, name text, client text, deleted_at timestamptz, deleted_by text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, c.name, p.deleted_at, w.full_name
  from public.projects p
  left join public.clients c on c.id = p.client_id
  left join public.profiles w on w.id = p.deleted_by
  where p.deleted_at is not null and public.is_admin()
  order by p.deleted_at desc
$$;

revoke all on function public.bin_project(uuid), public.restore_project(uuid),
  public.purge_project(uuid), public.deleted_projects() from public, anon;
grant execute on function public.bin_project(uuid), public.restore_project(uuid),
  public.purge_project(uuid), public.deleted_projects() to authenticated;

-- ---------- 4. Client reports leave deleted projects out ----------
create or replace view public.live_projects as
  select * from public.projects where deleted_at is null;
revoke all on public.live_projects from public, anon, authenticated;   -- only used inside the reports

do $$
declare f record;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('client_month_report', 'client_work_report', 'email_monthly_client_reports')
  loop
    execute replace(pg_get_functiondef(f.oid), ' public.projects ', ' public.live_projects ');
  end loop;
end $$;

notify pgrst, 'reload schema';
