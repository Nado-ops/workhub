-- 029: Project checklist (progress tracking)
--
-- Each project gets a checklist of work items: what has been done and what
-- still needs to be done. An item has an area (e.g. "Payments"), a status
-- (to do, in progress, waiting, done), and optionally an owner, a due date,
-- a link (e.g. a GitHub pull request) and notes.
--
-- The project's progress % is worked out from its checklist automatically
-- (done items / all items). Projects without a checklist keep their manual %.
--
-- Team (admin + staff) can see and change all items. Clients only see items
-- marked "show to client" on their own company's projects, read-only.
--
-- Safe to run once in the Supabase SQL Editor. Running it again is also safe.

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

grant select, insert, update, delete on public.project_items to authenticated;
