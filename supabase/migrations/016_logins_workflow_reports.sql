-- =====================================================================
-- 016 — Logins vault, project workflow & training, and the work-done report
-- Run this once in the Supabase SQL Editor (after 015).
--
-- 1. Logins vault
--    • credentials       — what a login is for (client, label, website). The username, password
--                          and notes are NOT in this table: they are encrypted in Supabase Vault.
--    • vault_access      — an admin switches on "can see passwords" for a staff member until a set
--                          time (usually the end of today) and can lock it again at any time.
--    • credential_views  — every time someone shows a password, who and when.
--    Only these functions touch the secrets: credential_save(), credential_reveal(),
--    credential_delete(), vault_grant(), vault_revoke(), my_vault_until().
--
-- 2. Workflow & training (inside each project; the client can read both)
--    • workflow_steps    — how the work is done, step by step
--    • training_sessions — who was trained, on what, when; the client can confirm it (confirm_training())
--
-- 3. client_work_report() — all work done for a client between two dates, for the printable report
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Logins vault
-- ---------------------------------------------------------------------
create table public.credentials (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid references public.clients (id) on delete cascade,     -- null = our own login
  project_id  uuid references public.projects (id) on delete set null,
  label       text not null,                         -- e.g. "WordPress admin", "Office Wi-Fi"
  kind        text not null default 'Website',       -- Website / Email / Wi-Fi / Server / Software / Remote / Other
  url         text,                                  -- where you log in (not secret)
  secret_id   uuid not null,                         -- points at the encrypted row in vault.secrets
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index credentials_client_idx on public.credentials (client_id);

create table public.vault_access (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  granted_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,                           -- set when an admin locks it early
  created_at  timestamptz not null default now()
);
create index vault_access_user_idx on public.vault_access (user_id, expires_at);

create table public.credential_views (
  id             uuid primary key default gen_random_uuid(),
  credential_id  uuid references public.credentials (id) on delete set null,
  label          text not null,                      -- kept even if the login is deleted later
  user_id        uuid references public.profiles (id) on delete set null,
  viewed_at      timestamptz not null default now()
);
create index credential_views_at_idx on public.credential_views (viewed_at desc);

-- The team can see THAT a login exists (label, client, website) — never the secret.
-- Nobody can write these tables directly; the functions below do it after checking.
alter table public.credentials enable row level security;
create policy "credentials: team reads" on public.credentials for select to authenticated using (public.is_staff());

alter table public.vault_access enable row level security;
create policy "vault access: admin reads all, staff own" on public.vault_access for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

alter table public.credential_views enable row level security;
create policy "credential views: admin reads" on public.credential_views for select to authenticated using (public.is_admin());

create trigger audit_credentials after insert or update or delete on public.credentials
  for each row execute function public.audit_row();
create trigger audit_vault_access after insert or update or delete on public.vault_access
  for each row execute function public.audit_row();

-- True for admins, and for staff whose access is switched on right now.
create or replace function public.has_vault_access()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin() or (public.is_staff() and exists (
    select 1 from public.vault_access
    where user_id = auth.uid() and revoked_at is null and expires_at > now()
  ))
$$;

-- When my access ends (null = none). Admins get 'infinity'.
create or replace function public.my_vault_until()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select case when public.is_admin() then 'infinity'::timestamptz else (
    select max(expires_at) from public.vault_access
    where user_id = auth.uid() and revoked_at is null and expires_at > now()
  ) end
$$;

-- Add or change a login. Pass p_id = null to add. On a change, a null username/password/notes keeps the old value.
create or replace function public.credential_save(
  p_id uuid, p_client uuid, p_project uuid, p_label text, p_kind text, p_url text,
  p_username text, p_password text, p_notes text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  old_secret jsonb := '{}'::jsonb;
  new_secret jsonb;
  sid uuid;
  cid uuid;
begin
  if not public.has_vault_access() then
    raise exception 'Only an admin, or someone the admin has given access today, can save logins';
  end if;
  if coalesce(trim(p_label), '') = '' then
    raise exception 'Give the login a name';
  end if;

  if p_id is not null then
    select secret_id into sid from public.credentials where id = p_id;
    if not found then raise exception 'Login not found'; end if;
    select decrypted_secret::jsonb into old_secret from vault.decrypted_secrets where id = sid;
  end if;

  new_secret := jsonb_build_object(
    'username', coalesce(p_username, old_secret ->> 'username', ''),
    'password', coalesce(p_password, old_secret ->> 'password', ''),
    'notes',    coalesce(p_notes,    old_secret ->> 'notes', '')
  );

  if p_id is null then
    sid := vault.create_secret(new_secret::text, null, 'Work Hub login');
    insert into public.credentials (client_id, project_id, label, kind, url, secret_id)
    values (p_client, p_project, trim(p_label), coalesce(nullif(trim(p_kind), ''), 'Other'), nullif(trim(p_url), ''), sid)
    returning id into cid;
    return cid;
  end if;

  perform vault.update_secret(sid, new_secret::text);
  update public.credentials
     set client_id = p_client, project_id = p_project, label = trim(p_label),
         kind = coalesce(nullif(trim(p_kind), ''), 'Other'), url = nullif(trim(p_url), ''), updated_at = now()
   where id = p_id;
  return p_id;
end;
$$;

-- Show a login's username, password and notes. Every call is written to credential_views.
create or replace function public.credential_reveal(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c public.credentials%rowtype;
  s jsonb;
begin
  if not public.has_vault_access() then
    raise exception 'Passwords are locked. Ask an admin to give you access for today.';
  end if;
  select * into c from public.credentials where id = p_id;
  if not found then raise exception 'Login not found'; end if;
  select decrypted_secret::jsonb into s from vault.decrypted_secrets where id = c.secret_id;
  insert into public.credential_views (credential_id, label, user_id) values (c.id, c.label, auth.uid());
  return coalesce(s, '{}'::jsonb);
end;
$$;

create or replace function public.credential_delete(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'Only an admin can delete logins'; end if;
  delete from public.credentials where id = p_id returning secret_id into sid;
  if sid is not null then delete from vault.secrets where id = sid; end if;
end;
$$;

-- Admin: let a staff member see passwords until p_until (max 7 days ahead).
create or replace function public.vault_grant(p_user uuid, p_until timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can give access'; end if;
  if not exists (select 1 from public.profiles where id = p_user and role = 'staff') then
    raise exception 'Access can only be given to staff';
  end if;
  if p_until <= now() or p_until > now() + interval '7 days' then
    raise exception 'Pick an end time within the next 7 days';
  end if;
  update public.vault_access set revoked_at = now()
   where user_id = p_user and revoked_at is null and expires_at > now();
  insert into public.vault_access (user_id, expires_at) values (p_user, p_until);
end;
$$;

-- Admin: lock passwords again for a staff member, straight away.
create or replace function public.vault_revoke(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can lock access'; end if;
  update public.vault_access set revoked_at = now()
   where user_id = p_user and revoked_at is null and expires_at > now();
end;
$$;

revoke execute on function public.credential_save(uuid, uuid, uuid, text, text, text, text, text, text) from public, anon;
revoke execute on function public.credential_reveal(uuid) from public, anon;
revoke execute on function public.credential_delete(uuid) from public, anon;
revoke execute on function public.vault_grant(uuid, timestamptz) from public, anon;
revoke execute on function public.vault_revoke(uuid) from public, anon;
grant execute on function public.credential_save(uuid, uuid, uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.credential_reveal(uuid) to authenticated;
grant execute on function public.credential_delete(uuid) to authenticated;
grant execute on function public.vault_grant(uuid, timestamptz) to authenticated;
grant execute on function public.vault_revoke(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 2. Workflow & training inside a project
-- ---------------------------------------------------------------------
create table public.workflow_steps (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  position    int not null default 0,                -- order of the steps
  title       text not null,                         -- e.g. "Add a new learner"
  details     text,                                  -- how it's done
  owner       text,                                  -- who does it, e.g. "Reception"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index workflow_steps_project_idx on public.workflow_steps (project_id, position);
create trigger workflow_steps_touch before update on public.workflow_steps
  for each row execute function public.touch_updated_at();

create table public.training_sessions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  topic         text not null,                       -- what was covered
  trained_on    date not null default current_date,
  minutes       int check (minutes is null or minutes > 0),
  attendees     text,                                -- names of the people trained
  trainer_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  notes         text,
  confirmed_at  timestamptz,                         -- the client confirmed they received it
  confirmed_by  uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index training_sessions_project_idx on public.training_sessions (project_id, trained_on);

alter table public.workflow_steps enable row level security;
create policy "workflow: team manages" on public.workflow_steps for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "workflow: client reads own" on public.workflow_steps for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.client_id = public.my_client_id()));

alter table public.training_sessions enable row level security;
create policy "training: team manages" on public.training_sessions for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "training: client reads own" on public.training_sessions for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.client_id = public.my_client_id()));

create trigger audit_workflow_steps after insert or update or delete on public.workflow_steps
  for each row execute function public.audit_row();
create trigger audit_training_sessions after insert or update or delete on public.training_sessions
  for each row execute function public.audit_row();

-- The client ticks "Yes, we received this training".
create or replace function public.confirm_training(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.training_sessions t
     set confirmed_at = now(), confirmed_by = auth.uid()
   where t.id = p_id and t.confirmed_at is null
     and exists (select 1 from public.projects p where p.id = t.project_id and p.client_id = public.my_client_id());
  if not found then raise exception 'Training not found or already confirmed'; end if;
end;
$$;
revoke execute on function public.confirm_training(uuid) from public, anon;
grant execute on function public.confirm_training(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Work-done report: everything for one client between two dates.
--    Team: any client. Client: own only (internal tasks are left out for clients).
-- ---------------------------------------------------------------------
create or replace function public.client_work_report(p_client uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t_from timestamptz := p_from::timestamptz;
  t_to   timestamptz := (p_to + 1)::timestamptz;      -- include the whole last day
  team   boolean := public.is_staff();
  c      public.clients%rowtype;
begin
  if not (team or p_client = public.my_client_id()) then raise exception 'Not allowed'; end if;
  if p_to < p_from then raise exception 'The end date is before the start date'; end if;
  select * into c from public.clients where id = p_client;
  if not found then raise exception 'Client not found'; end if;

  return jsonb_build_object(
    'client', jsonb_build_object('name', c.name, 'plan', c.plan),
    'from', p_from, 'to', p_to,

    'remote', (select coalesce(jsonb_agg(jsonb_build_object(
        'started_at', r.started_at,
        'minutes', greatest(1, round(extract(epoch from (coalesce(r.ended_at, now()) - r.started_at)) / 60)),
        'tool', r.tool, 'note', r.note, 'ticket_id', r.ticket_id, 'person', p.full_name
      ) order by r.started_at), '[]'::jsonb)
      from public.remote_sessions r left join public.profiles p on p.id = r.user_id
      where r.client_id = p_client and r.started_at >= t_from and r.started_at < t_to),

    'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'status', t.status, 'created_at', t.created_at, 'resolved_at', t.resolved_at
      ) order by t.created_at), '[]'::jsonb)
      from public.tickets t
      where t.client_id = p_client
        and ((t.created_at >= t_from and t.created_at < t_to) or (t.resolved_at >= t_from and t.resolved_at < t_to))),

    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', pr.name, 'phase', pr.phase, 'progress', pr.progress, 'status', pr.status, 'due_date', pr.due_date
      ) order by pr.status, pr.name), '[]'::jsonb)
      from public.projects pr where pr.client_id = p_client and (pr.status <> 'done' or pr.created_at >= t_from)),

    'training', (select coalesce(jsonb_agg(jsonb_build_object(
        'topic', ts.topic, 'trained_on', ts.trained_on, 'minutes', ts.minutes, 'attendees', ts.attendees,
        'project', pr.name, 'trainer', p.full_name, 'confirmed', ts.confirmed_at is not null
      ) order by ts.trained_on), '[]'::jsonb)
      from public.training_sessions ts
      join public.projects pr on pr.id = ts.project_id
      left join public.profiles p on p.id = ts.trainer_id
      where pr.client_id = p_client and ts.trained_on between p_from and p_to),

    'time_minutes', (select coalesce(sum(minutes), 0) from public.time_entries
      where client_id = p_client and work_date between p_from and p_to),

    'tasks', case when team then (select coalesce(jsonb_agg(jsonb_build_object(
        'title', k.title, 'done_at', k.done_at, 'person', p.full_name
      ) order by k.done_at), '[]'::jsonb)
      from public.tasks k left join public.profiles p on p.id = k.assignee_id
      where k.client_id = p_client and k.status = 'done' and k.done_at >= t_from and k.done_at < t_to)
      else '[]'::jsonb end
  );
end;
$$;
revoke execute on function public.client_work_report(uuid, date, date) from public, anon;
grant execute on function public.client_work_report(uuid, date, date) to authenticated;
