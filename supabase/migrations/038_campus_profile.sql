-- =====================================================================
-- 038: Everything about a campus in one place
-- Run this once in the Supabase SQL Editor (after 037). Safe to run again. Nothing is changed or deleted.
--
--   1. client_assets   what is installed at a client or campus: internet lines, MikroTiks, phones, cameras...
--                      with the provider, who to contact there, and when a contract ends. Never passwords
--                      (those stay in the logins vault).
--   2. client_plans    the 5-year plan: what should happen in which year, per campus.
--   3. campus_id on people, logins, websites, vendors and tasks, so they can belong to a campus too
--      (tickets and projects already have it since 032). Empty = the whole client.
--
-- Who sees what: the team (admin + staff). Clients see none of it. Private clients stay private (034).
-- =====================================================================

-- ---------- 1. What is installed ----------
create table if not exists public.client_assets (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id) on delete cascade,
  campus_id      uuid references public.campuses (id) on delete set null,
  category       text not null default 'Other',
  name           text not null check (length(trim(name)) > 0),   -- e.g. "MikroTik router", "Fibre line"
  quantity       int not null default 1 check (quantity > 0),
  model          text,                                            -- make and model, or line speed
  location       text,                                            -- e.g. "Server room, admin block"
  provider       text,                                            -- who supplies or supports it
  provider_contact text,                                          -- name, phone or email at the provider
  account_ref    text,                                            -- account or circuit number
  status         text not null default 'working' check (status in ('working', 'problem', 'planned', 'retired')),
  contract_ends  date,
  notes          text,
  created_at     timestamptz not null default now()
);
create index if not exists client_assets_client_idx on public.client_assets (client_id);

-- ---------- 2. The 5-year plan ----------
create table if not exists public.client_plans (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  campus_id   uuid references public.campuses (id) on delete set null,
  year        int not null check (year between 2020 and 2100),
  area        text not null default 'Other',
  title       text not null check (length(trim(title)) > 0),
  status      text not null default 'planned' check (status in ('planned', 'doing', 'done')),
  est_cost    numeric(12,2) check (est_cost >= 0),
  notes       text,
  created_at  timestamptz not null default now()
);
create index if not exists client_plans_client_idx on public.client_plans (client_id, year);

-- ---------- Who may see them: the team, and private clients stay hidden ----------
do $$
declare t text;
begin
  foreach t in array array['client_assets', 'client_plans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team all" on public.%I', t);
    execute format('create policy "team all" on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
    execute format('drop policy if exists "private clients: hide" on public.%I', t);
    execute format(
      'create policy "private clients: hide" on public.%I as restrictive for all to authenticated
         using (public.can_see_client(client_id)) with check (public.can_see_client(client_id))', t);
  end loop;
end;
$$;

-- ---------- 3. People, logins, websites, vendors and tasks can belong to a campus ----------
alter table public.contacts    add column if not exists campus_id uuid references public.campuses (id) on delete set null;
alter table public.credentials add column if not exists campus_id uuid references public.campuses (id) on delete set null;
alter table public.sites       add column if not exists campus_id uuid references public.campuses (id) on delete set null;
alter table public.vendors     add column if not exists campus_id uuid references public.campuses (id) on delete set null;
alter table public.tasks       add column if not exists campus_id uuid references public.campuses (id) on delete set null;

-- The campus must belong to the same client (same check as tickets and projects, from 032)
do $$
declare t text;
begin
  foreach t in array array['client_assets', 'client_plans', 'contacts', 'credentials', 'sites', 'vendors', 'tasks'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_campus_check', t);
    execute format(
      'create trigger %I before insert or update of campus_id, client_id on public.%I
         for each row execute function public.campus_matches_client()', t || '_campus_check', t);
  end loop;
end;
$$;

-- Logins can only be changed through functions, so this one links a login to a campus.
-- It never reads or shows the password.
create or replace function public.credential_set_campus(p_id uuid, p_campus uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Only the team can link a login to a campus';
  end if;
  update public.credentials set campus_id = p_campus
   where id = p_id and (client_id is null or public.can_see_client(client_id));
  if not found then raise exception 'Login not found'; end if;
end;
$$;
revoke execute on function public.credential_set_campus(uuid, uuid) from public, anon;
grant execute on function public.credential_set_campus(uuid, uuid) to authenticated;

-- Tell the app about the new tables and columns straight away
notify pgrst, 'reload schema';
