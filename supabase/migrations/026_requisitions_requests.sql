-- =====================================================================
-- 026 — Requisitions and internal requests (team only; clients see none of it)
--
--   • Purchase requisitions: staff ask to buy something (items, estimated
--     cost incl. VAT, supplier, optional quote file). Admins and people with
--     the Finance power approve or decline, then mark it ordered and received.
--     Numbers look like REQ-0001.
--   • Internal requests: staff ask the team for help (access, equipment, IT,
--     HR/admin…). These are tasks with kind = 'request', so they also show up
--     in Tasks and My work. Nobody picked? Admins get notified.
--
-- Safe to run once. Paste into Supabase → SQL Editor → Run.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Purchase requisitions
-- ---------------------------------------------------------------------
create sequence public.requisition_number_seq start 1;

create table public.requisitions (
  id            uuid primary key default gen_random_uuid(),
  number        text unique,                                   -- REQ-0001, filled in automatically
  requested_by  uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title         text not null,                                 -- e.g. "Laptop for Thabo"
  reason        text,                                          -- why we need it
  supplier      text,                                          -- who to buy from (free text)
  vendor_id     uuid references public.vendors (id) on delete set null,  -- or one of your vendors
  client_id     uuid references public.clients (id) on delete set null,  -- for a client job (optional)
  project_id    uuid references public.projects (id) on delete set null,
  needed_by     date,
  quote_path    text,                                          -- supplier quote, in the private 'receipts' bucket
  status        text not null default 'waiting'
                check (status in ('waiting', 'approved', 'declined', 'ordered', 'received', 'cancelled')),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  decision_note text,                                          -- e.g. why it was declined
  created_at    timestamptz not null default now()
);
create index requisitions_requested_by_idx on public.requisitions (requested_by, created_at desc);
create index requisitions_status_idx on public.requisitions (status);

create table public.requisition_lines (
  id              uuid primary key default gen_random_uuid(),
  requisition_id  uuid not null references public.requisitions (id) on delete cascade,
  position        int not null default 0,
  description     text not null,
  qty             numeric(10,2) not null default 1 check (qty > 0),
  unit_price      numeric(12,2) not null default 0 check (unit_price >= 0)  -- estimated, incl. VAT
);
create index on public.requisition_lines (requisition_id);

-- Estimated total per requisition (same number on every screen)
create view public.requisition_totals with (security_invoker = true) as
select r.id as requisition_id, coalesce(sum(l.qty * l.unit_price), 0)::numeric(12,2) as total
from public.requisitions r left join public.requisition_lines l on l.requisition_id = r.id
group by r.id;

-- Number + who decided, filled in by the database (so nobody can fake them)
create or replace function public.requisitions_stamp()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'REQ-' || lpad(nextval('public.requisition_number_seq')::text, 4, '0');
    new.decided_by := null; new.decided_at := null;
  elsif new.status is distinct from old.status and new.status in ('approved', 'declined') then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end;
$$;
create trigger requisitions_stamp before insert or update on public.requisitions
  for each row execute function public.requisitions_stamp();

alter table public.requisitions      enable row level security;
alter table public.requisition_lines enable row level security;

-- Staff: see and send their own; change or cancel it only while it's still waiting
create policy "requisitions: own read" on public.requisitions for select to authenticated
  using (public.is_staff() and requested_by = auth.uid());
create policy "requisitions: own send" on public.requisitions for insert to authenticated
  with check (public.is_staff() and requested_by = auth.uid() and status = 'waiting');
create policy "requisitions: own edit while waiting" on public.requisitions for update to authenticated
  using (requested_by = auth.uid() and status = 'waiting')
  with check (requested_by = auth.uid() and status in ('waiting', 'cancelled'));
-- Admins and the Finance power: everything (approve, decline, ordered, received)
create policy "requisitions: finance all" on public.requisitions for all to authenticated
  using (public.can('finance')) with check (public.can('finance'));

create policy "requisition lines: read with parent" on public.requisition_lines for select to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id));   -- the parent's rules apply
create policy "requisition lines: own while waiting" on public.requisition_lines for all to authenticated
  using (exists (select 1 from public.requisitions r where r.id = requisition_id and r.requested_by = auth.uid() and r.status = 'waiting'))
  with check (exists (select 1 from public.requisitions r where r.id = requisition_id and r.requested_by = auth.uid() and r.status = 'waiting'));
create policy "requisition lines: finance all" on public.requisition_lines for all to authenticated
  using (public.can('finance')) with check (public.can('finance'));

-- Send a requisition and its items in one go (all or nothing)
create or replace function public.submit_requisition(
  p_title text, p_reason text, p_supplier text, p_vendor uuid, p_client uuid, p_project uuid,
  p_needed_by date, p_quote_path text, p_lines jsonb
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  item jsonb;
  v_pos int := 0;
begin
  if not public.is_staff() then raise exception 'Team only'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Say what you need'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'Add between 1 and 100 items';
  end if;
  -- Quote files must be in your own folder
  if p_quote_path is not null and split_part(p_quote_path, '/', 1) <> auth.uid()::text then
    raise exception 'That quote file isn''t yours';
  end if;

  insert into public.requisitions (title, reason, supplier, vendor_id, client_id, project_id, needed_by, quote_path)
  values (btrim(p_title), nullif(btrim(p_reason), ''), nullif(btrim(p_supplier), ''), p_vendor, p_client, p_project,
          p_needed_by, p_quote_path)
  returning id into v_id;

  for item in select value from jsonb_array_elements(p_lines) loop
    if nullif(btrim(item->>'description'), '') is null or (item->>'qty')::numeric <= 0 or (item->>'unit_price')::numeric < 0 then
      raise exception 'Each item needs a description, a quantity and a price of zero or more';
    end if;
    insert into public.requisition_lines (requisition_id, position, description, qty, unit_price)
    values (v_id, v_pos, btrim(item->>'description'), (item->>'qty')::numeric, (item->>'unit_price')::numeric);
    v_pos := v_pos + 1;
  end loop;
  return v_id;
end;
$$;
revoke all on function public.submit_requisition(text, text, text, uuid, uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.submit_requisition(text, text, text, uuid, uuid, uuid, date, text, jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 2. Internal requests = tasks with kind 'request'
-- ---------------------------------------------------------------------
alter table public.tasks
  add column kind     text not null default 'task' check (kind in ('task', 'request')),
  add column category text,          -- requests: IT & access, Equipment, HR & admin, Other…
  add column response text;          -- requests: the answer for the person who asked


-- ---------------------------------------------------------------------
-- 3. Notifications
-- ---------------------------------------------------------------------
-- Requisitions also reach people with the Finance power (same as claims). Copied from 013 + 'requisition'.
create or replace function public.notify_admins(p_kind text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    select p.id from public.profiles p left join public.roles ro on ro.id = p.role_id
    where p.role = 'admin'
       or (p.role = 'staff' and ((p_kind = 'leave' and 'hr' = any (ro.permissions))
                              or (p_kind in ('claim', 'requisition') and 'finance' = any (ro.permissions))))
  loop
    perform public.notify(r.id, p_kind, p_title, p_body, p_link);
  end loop;
end;
$$;
revoke all on function public.notify_admins(text, text, text, text) from public, anon, authenticated;

-- Email copies for requisitions and requests too (people who switched on email notifications).
-- Copied from 014 + 'requisition', 'request'.
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.profiles%rowtype;
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  insert into public.notifications (user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);

  if p_kind in ('task', 'announcement', 'leave', 'claim', 'event', 'lead', 'requisition', 'request') then
    select * into p from public.profiles where id = p_user;
    if p.email_notifications and p.email is not null then
      perform public.send_email('notification_' || p_kind, array[p.email], p_title,
        public.email_layout(p_title, coalesce('<p>' || public.html_escape(p_body) || '</p>', ''), 'Open Work Hub', p_link));
    end if;
  end if;
end;
$$;
revoke all on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

-- Requisitions: approvers hear about new ones; the person hears what happened to theirs.
create or replace function public.notify_on_requisition()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify_admins('requisition', public.actor_name() || ' asked to buy something',
      new.number || ' · ' || new.title, '/app/requests');
  elsif new.status is distinct from old.status and new.status not in ('waiting', 'cancelled') then
    perform public.notify(new.requested_by, 'requisition',
      'Your requisition ' || new.number || ' was ' || new.status,
      new.title || coalesce(' · ' || new.decision_note, ''), '/app/requests');
  end if;
  return new;
end;
$$;
create trigger notify_on_requisition after insert or update of status on public.requisitions
  for each row execute function public.notify_on_requisition();

-- Requests nobody was picked for go to the admins; the asker hears when it's answered or done.
-- (The normal task trigger already tells an assignee "X gave you a task".)
create or replace function public.notify_on_request()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind <> 'request' then return new; end if;
  if tg_op = 'INSERT' and new.assignee_id is null then
    perform public.notify_admins('request', public.actor_name() || ' needs help',
      coalesce(new.category || ' · ', '') || new.title, '/app/requests');
  elsif tg_op = 'UPDATE' and new.response is distinct from old.response and new.response is not null
        and new.status = old.status then
    perform public.notify(new.created_by, 'request', public.actor_name() || ' answered your request',
      new.title || ' · ' || left(new.response, 140), '/app/requests');
  end if;
  return new;
end;
$$;
create trigger notify_on_request after insert or update on public.tasks
  for each row execute function public.notify_on_request();
