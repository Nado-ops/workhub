-- =====================================================================
-- 029 — Grievances (formal complaints, three-level procedure)
--
-- What this does:
--   • grievances          — one row per grievance a team member logs
--                           (category, subject, details, optional file,
--                           wants a meeting, current level 1–3, status).
--   • grievance_updates   — the timeline: every response, outcome,
--                           escalation, reply and withdrawal, with who and when.
--   • Row Level Security:  the person who logged it sees only their own;
--                           admins and staff with the HR power (can('hr'))
--                           see and handle all. Nobody else. Clients never.
--   • Functions for the employee (SECURITY DEFINER, no open UPDATE policy):
--       grievance_reply(id, text)     — add a reply / more information
--       grievance_escalate(id, text)  — not happy → move to the next level
--       grievance_withdraw(id, text)  — withdraw it
--   • Function for handlers:
--       grievance_respond(id, text, action) — action = 'discuss' | 'resolve' | 'escalate'
--   • Notifications (bell only, no email, no activity log):
--       new / escalated → admins + HR people; response → the employee.
--   • Storage: team members may upload to their own hr-docs/<their id>/grievances/ folder.
--
-- Safe to run: it only ADDS new tables, functions, policies and a trigger.
-- Nothing existing is changed or deleted. Run it once in the Supabase SQL Editor.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.grievances (
  id             uuid primary key default gen_random_uuid(),
  ref            bigint generated always as identity,                 -- shown as GRV-0001
  user_id        uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  category       text not null check (category in ('conditions', 'tools', 'treatment', 'pay', 'safety', 'other')),
  subject        text not null check (length(subject) between 3 and 200),
  details        text not null check (length(details) between 3 and 5000),
  file_path      text,                                                  -- hr-docs/<user id>/grievances/…
  wants_meeting  boolean not null default false,
  level          int not null default 1 check (level between 1 and 3), -- 1 manager, 2 senior manager, 3 HR / director
  status         text not null default 'open' check (status in ('open', 'in_discussion', 'resolved', 'withdrawn')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists grievances_user_idx on public.grievances (user_id, created_at desc);
create index if not exists grievances_status_idx on public.grievances (status, level);

create table if not exists public.grievance_updates (
  id            uuid primary key default gen_random_uuid(),
  grievance_id  uuid not null references public.grievances (id) on delete cascade,
  author_id     uuid references public.profiles (id) on delete set null default auth.uid(),
  kind          text not null check (kind in ('response', 'reply', 'escalated', 'resolved', 'withdrawn')),
  level         int not null check (level between 1 and 3),
  body          text,
  created_at    timestamptz not null default now()
);
create index if not exists grievance_updates_idx on public.grievance_updates (grievance_id, created_at);

-- ---------- Row Level Security ----------
alter table public.grievances enable row level security;
alter table public.grievance_updates enable row level security;

-- Who may handle grievances: admins, and staff whose custom role has the HR power.
-- (public.can('hr') is true for admins too.)
create policy "grievances: own read" on public.grievances for select to authenticated
  using (user_id = auth.uid());
create policy "grievances: hr read" on public.grievances for select to authenticated
  using (public.can('hr'));
-- Team members log their own. Level and status always start at 1 / open.
create policy "grievances: team logs own" on public.grievances for insert to authenticated
  with check (public.is_staff() and user_id = auth.uid() and level = 1 and status = 'open');
-- No UPDATE / DELETE policies: every change goes through the functions below.

create policy "grievance updates: own read" on public.grievance_updates for select to authenticated
  using (exists (select 1 from public.grievances g where g.id = grievance_id and g.user_id = auth.uid()));
create policy "grievance updates: hr read" on public.grievance_updates for select to authenticated
  using (public.can('hr'));
-- No direct INSERT either: updates are written by the functions.

-- ---------- Helpers ----------
-- Tell every handler (admins + people with the HR power), except the person acting.
create or replace function public.notify_grievance_handlers(p_title text, p_body text)
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    select p.id from public.profiles p
    left join public.roles ro on ro.id = p.role_id
    where (p.role = 'admin' or (p.role = 'staff' and 'hr' = any (coalesce(ro.permissions, '{}'))))
      and (p.access_blocked_until is null or p.access_blocked_until <= now())
  loop
    perform public.notify(r.id, 'grievance', p_title, p_body, '/app/grievances');
  end loop;
end;
$$;
revoke all on function public.notify_grievance_handlers(text, text) from public, anon, authenticated;

-- New grievance → tell the handlers (subject only, never the details).
create or replace function public.on_grievance_logged()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.notify_grievance_handlers('New grievance (level 1) from ' || public.actor_name(), new.subject);
  return new;
end;
$$;
drop trigger if exists grievance_logged on public.grievances;
create trigger grievance_logged after insert on public.grievances
  for each row execute function public.on_grievance_logged();

-- ---------- Employee functions ----------
create or replace function public.grievance_reply(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.grievances;
begin
  select * into g from public.grievances where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Grievance not found'; end if;
  if g.status in ('resolved', 'withdrawn') then raise exception 'This grievance is closed'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Write a reply first'; end if;
  insert into public.grievance_updates (grievance_id, kind, level, body) values (p_id, 'reply', g.level, trim(p_body));
  update public.grievances set updated_at = now() where id = p_id;
  perform public.notify_grievance_handlers(public.actor_name() || ' replied on a grievance', g.subject);
end;
$$;

create or replace function public.grievance_escalate(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.grievances;
begin
  select * into g from public.grievances where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Grievance not found'; end if;
  if g.status = 'withdrawn' then raise exception 'This grievance was withdrawn'; end if;
  if g.level >= 3 then raise exception 'This grievance is already at the highest level'; end if;
  update public.grievances set level = g.level + 1, status = 'open', updated_at = now() where id = p_id;
  insert into public.grievance_updates (grievance_id, kind, level, body)
    values (p_id, 'escalated', g.level + 1, nullif(trim(coalesce(p_reason, '')), ''));
  perform public.notify_grievance_handlers('Grievance moved to level ' || (g.level + 1) || ' by ' || public.actor_name(), g.subject);
end;
$$;

create or replace function public.grievance_withdraw(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.grievances;
begin
  select * into g from public.grievances where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Grievance not found'; end if;
  if g.status in ('resolved', 'withdrawn') then raise exception 'This grievance is already closed'; end if;
  update public.grievances set status = 'withdrawn', updated_at = now() where id = p_id;
  insert into public.grievance_updates (grievance_id, kind, level, body)
    values (p_id, 'withdrawn', g.level, nullif(trim(coalesce(p_reason, '')), ''));
  perform public.notify_grievance_handlers(public.actor_name() || ' withdrew a grievance', g.subject);
end;
$$;

-- ---------- Handler function (admins + HR power) ----------
-- action: 'discuss' (respond, keep open as "in discussion"), 'resolve' (record the outcome and close),
--         'escalate' (move to the next level).
create or replace function public.grievance_respond(p_id uuid, p_body text, p_action text)
returns void language plpgsql security definer set search_path = ''
as $$
declare g public.grievances; new_level int;
begin
  if not public.can('hr') then raise exception 'Only admins and HR can respond to grievances'; end if;
  select * into g from public.grievances where id = p_id;
  if not found then raise exception 'Grievance not found'; end if;
  if g.status = 'withdrawn' then raise exception 'This grievance was withdrawn'; end if;
  if p_action not in ('discuss', 'resolve', 'escalate') then raise exception 'Unknown action'; end if;
  if p_action <> 'escalate' and coalesce(trim(p_body), '') = '' then raise exception 'Write a response first'; end if;

  if p_action = 'discuss' then
    update public.grievances set status = 'in_discussion', updated_at = now() where id = p_id;
    insert into public.grievance_updates (grievance_id, kind, level, body) values (p_id, 'response', g.level, trim(p_body));
    perform public.notify(g.user_id, 'grievance', 'Response on your grievance', g.subject, '/app/grievances');
  elsif p_action = 'resolve' then
    update public.grievances set status = 'resolved', updated_at = now() where id = p_id;
    insert into public.grievance_updates (grievance_id, kind, level, body) values (p_id, 'resolved', g.level, trim(p_body));
    perform public.notify(g.user_id, 'grievance', 'Outcome on your grievance', g.subject, '/app/grievances');
  else
    if g.level >= 3 then raise exception 'This grievance is already at the highest level'; end if;
    new_level := g.level + 1;
    update public.grievances set level = new_level, status = 'open', updated_at = now() where id = p_id;
    insert into public.grievance_updates (grievance_id, kind, level, body)
      values (p_id, 'escalated', new_level, nullif(trim(coalesce(p_body, '')), ''));
    perform public.notify(g.user_id, 'grievance', 'Your grievance moved to level ' || new_level, g.subject, '/app/grievances');
    perform public.notify_grievance_handlers('Grievance moved to level ' || new_level, g.subject);
  end if;
end;
$$;

revoke all on function public.grievance_reply(uuid, text) from public, anon;
revoke all on function public.grievance_escalate(uuid, text) from public, anon;
revoke all on function public.grievance_withdraw(uuid, text) from public, anon;
revoke all on function public.grievance_respond(uuid, text, text) from public, anon;
grant execute on function public.grievance_reply(uuid, text) to authenticated;
grant execute on function public.grievance_escalate(uuid, text) to authenticated;
grant execute on function public.grievance_withdraw(uuid, text) to authenticated;
grant execute on function public.grievance_respond(uuid, text, text) to authenticated;

-- ---------- Storage: team members upload to their own grievances folder ----------
-- Path: hr-docs/<their user id>/grievances/<file>. Reading their own folder is already
-- covered by "hr-docs: staff read own and shared"; admins and HR already have full access.
drop policy if exists "hr-docs: staff upload own grievance files" on storage.objects;
create policy "hr-docs: staff upload own grievance files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'hr-docs' and public.is_staff()
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] = 'grievances'
  );
