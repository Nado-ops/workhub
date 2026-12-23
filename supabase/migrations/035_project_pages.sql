-- =====================================================================
-- 035: Project pages (checklist, resources, updates)
-- Run this once in the Supabase SQL Editor (after 034). Safe to run again.
--
--   1. project_items      the checklist: what's done, what's open, what's blocked and who we're waiting on.
--                         The project's progress % is worked out from it (done / all items).
--                         Projects without a checklist keep their manual %.
--   2. project_resources  every link that belongs to the project: live site, code, dashboards, documents.
--                         Links only. Passwords belong in the Logins vault.
--   3. project_updates    a running log of notes and decisions.
--   4. projects.summary   one or two sentences on what the project is for (the client can read this).
--
-- Who sees what: the team manages all of it. Clients only see checklist items marked
-- "show to client" on their own projects; they never see resources or updates.
-- Private clients (034) stay hidden from staff.
-- =====================================================================

alter table public.projects add column if not exists summary text
  check (summary is null or char_length(summary) <= 600);

-- ---------- 1. Checklist ----------
create table if not exists public.project_items (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  position        int not null default 0,
  area            text check (area is null or char_length(area) <= 60),
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  status          text not null default 'todo'
                  check (status in ('todo', 'doing', 'waiting', 'done')),
  owner_id        uuid references public.profiles (id) on delete set null,
  due_date        date,
  done_on         date,
  waiting_on      text check (waiting_on is null or char_length(waiting_on) <= 80),   -- who or what is holding it up, e.g. 'Finance'
  link            text check (link is null or (char_length(link) <= 500 and link ~* '^https?://')),
  notes           text check (notes is null or char_length(notes) <= 2000),
  client_visible  boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists project_items_project_idx on public.project_items (project_id, position);

drop trigger if exists project_items_touch on public.project_items;
create trigger project_items_touch before update on public.project_items
  for each row execute function public.touch_updated_at();

-- Stamp the day an item was finished (and clear it if it's reopened)
create or replace function public.project_items_done_on()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.done_on := coalesce(new.done_on, current_date);
  elsif new.status <> 'done' then
    new.done_on := null;
  end if;
  return new;
end;
$$;

drop trigger if exists project_items_done_on on public.project_items;
create trigger project_items_done_on before insert or update of status on public.project_items
  for each row execute function public.project_items_done_on();

-- Keep projects.progress in step with the checklist
create or replace function public.project_items_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid := coalesce(new.project_id, old.project_id);
  v_total   int;
  v_done    int;
begin
  select count(*), count(*) filter (where status = 'done')
  into v_total, v_done
  from public.project_items
  where project_id = v_project;

  if v_total > 0 then
    update public.projects
    set progress = round(100.0 * v_done / v_total)
    where id = v_project;
  end if;

  -- An item moved to another project: update the old one too
  if tg_op = 'UPDATE' and old.project_id is distinct from new.project_id then
    select count(*), count(*) filter (where status = 'done')
    into v_total, v_done
    from public.project_items
    where project_id = old.project_id;
    if v_total > 0 then
      update public.projects set progress = round(100.0 * v_done / v_total) where id = old.project_id;
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.project_items_progress() from public, anon, authenticated;

drop trigger if exists project_items_progress on public.project_items;
create trigger project_items_progress after insert or update or delete on public.project_items
  for each row execute function public.project_items_progress();

alter table public.project_items enable row level security;

drop policy if exists "team manages project items" on public.project_items;
create policy "team manages project items" on public.project_items
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "client reads shared items on own projects" on public.project_items;
create policy "client reads shared items on own projects" on public.project_items
  for select to authenticated
  using (
    client_visible
    and exists (
      select 1 from public.projects p
      where p.id = project_items.project_id
        and p.client_id is not null
        and p.client_id = public.my_client_id()
    )
  );

-- Private clients (migration 034): hide items of projects this person can't see.
-- RESTRICTIVE = it can only hide more, never show more.
drop policy if exists "private clients: hide project" on public.project_items;
create policy "private clients: hide project" on public.project_items
  as restrictive for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id))
  with check (exists (select 1 from public.projects p where p.id = project_id));

grant select, insert, update, delete on public.project_items to authenticated;

-- ---------- 2. Resources ----------
create table if not exists public.project_resources (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 120),
  url         text not null check (char_length(url) <= 500 and url ~* '^https?://'),
  kind        text not null default 'Other'
              check (kind in ('Live site', 'Code', 'Dashboard', 'Document', 'Design', 'Other')),
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now()
);
create index if not exists project_resources_project_idx on public.project_resources (project_id);

-- ---------- 3. Updates ----------
create table if not exists public.project_updates (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  kind         text not null default 'note' check (kind in ('note', 'decision')),
  body         text not null check (char_length(btrim(body)) between 1 and 2000),
  happened_on  date not null default current_date,
  author_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists project_updates_project_idx on public.project_updates (project_id, happened_on desc);

-- ---------- Security for 2 and 3: team only, private clients hidden ----------
do $$
declare t text;
begin
  foreach t in array array['project_resources', 'project_updates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team manages" on public.%I', t);
    execute format('create policy "team manages" on public.%I for all to authenticated
                      using (public.is_staff()) with check (public.is_staff())', t);
    execute format('drop policy if exists "private clients: hide project" on public.%I', t);
    execute format('create policy "private clients: hide project" on public.%I as restrictive for all to authenticated
                      using (exists (select 1 from public.projects p where p.id = project_id))
                      with check (exists (select 1 from public.projects p where p.id = project_id))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
