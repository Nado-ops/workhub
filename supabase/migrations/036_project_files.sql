-- =====================================================================
-- 036: Files on projects
-- Run this once in the Supabase SQL Editor (after 035). Safe to run again.
--
-- A private bucket for a project's documents: quotes, contracts, site plans,
-- order forms, photos. Path: <project id>/<file>. Up to 25 MB each.
-- Team only: clients never see these files, and staff never see files on a
-- private client's projects.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 26214400, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
])
on conflict (id) do nothing;

-- Is this a project the current team member may work on?
create or replace function public.can_use_project_files(project_ref text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_staff() and exists (
    select 1 from public.projects p
    where p.id::text = project_ref and public.can_see_client(p.client_id)
  );
$$;
revoke all on function public.can_use_project_files(text) from public, anon;
grant execute on function public.can_use_project_files(text) to authenticated;

drop policy if exists "project-files: read" on storage.objects;
create policy "project-files: read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and public.can_use_project_files((storage.foldername(name))[1]));

drop policy if exists "project-files: upload" on storage.objects;
create policy "project-files: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and public.can_use_project_files((storage.foldername(name))[1]));

drop policy if exists "project-files: delete" on storage.objects;
create policy "project-files: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and public.can_use_project_files((storage.foldername(name))[1]));
