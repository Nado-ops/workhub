-- =====================================================================
-- 032 — Campuses (sites inside one client)
--
-- Why: The Leadership College has more than one campus (two main
-- campuses and a junior campus). We want one client in Work Hub, but
-- tickets and projects tagged with the campus they're for.
--
-- What this does:
--   • campuses — a list of campuses (or sites/branches) for a client.
--     Admins add, rename and remove them on the Clients page.
--   • tickets.campus_id and projects.campus_id — optional. Empty means
--     "the whole client / not campus-specific".
--   • A check that a ticket's or project's campus belongs to the same
--     client (so a TLC campus can't end up on another client's ticket).
--   • Removing a campus never removes tickets or projects: their campus
--     just goes back to empty.
--
-- Who sees what (same as clients):
--   team (admin + staff) read all; admins add/edit/remove;
--   a client reads only their own company's campuses.
--
-- Safe to run: it only ADDS a table, two columns, a function and
-- triggers. Nothing existing is changed or deleted. Run it once.
-- =====================================================================

create table if not exists public.campuses (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients (id) on delete cascade,
  name       text not null check (length(trim(name)) > 0),
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

-- No two campuses with the same name at one client (not case-sensitive)
create unique index if not exists campuses_client_name_idx on public.campuses (client_id, lower(name));

alter table public.campuses enable row level security;

create policy "campuses: team reads all"     on public.campuses for select to authenticated using (public.is_staff());
create policy "campuses: client reads own"   on public.campuses for select to authenticated using (client_id = public.my_client_id());
create policy "campuses: admin adds"         on public.campuses for insert to authenticated with check (public.is_admin());
create policy "campuses: admin updates"      on public.campuses for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "campuses: admin deletes"      on public.campuses for delete to authenticated using (public.is_admin());

-- ---------- Tag tickets and projects with a campus ----------
alter table public.tickets  add column if not exists campus_id uuid references public.campuses (id) on delete set null;
alter table public.projects add column if not exists campus_id uuid references public.campuses (id) on delete set null;

create index if not exists tickets_campus_idx  on public.tickets (campus_id);
create index if not exists projects_campus_idx on public.projects (campus_id);

-- ---------- The campus must belong to the same client ----------
-- If the client changes and the old campus doesn't belong to the new client, the campus is cleared.
create or replace function public.campus_matches_client()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.campus_id is not null and not exists (
    select 1 from public.campuses c where c.id = new.campus_id and c.client_id = new.client_id
  ) then
    if tg_op = 'UPDATE' and new.client_id is distinct from old.client_id then
      new.campus_id := null;          -- moved to another client: drop the old campus
    else
      raise exception 'That campus belongs to a different client.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tickets_campus_check on public.tickets;
create trigger tickets_campus_check
  before insert or update of campus_id, client_id on public.tickets
  for each row execute function public.campus_matches_client();

drop trigger if exists projects_campus_check on public.projects;
create trigger projects_campus_check
  before insert or update of campus_id, client_id on public.projects
  for each row execute function public.campus_matches_client();
