-- =====================================================================
-- 030 — Who solved a ticket (tickets.resolved_by)
--
-- Why: the Overview gave credit for a solved ticket to whoever it was
-- ASSIGNED to. If someone else closed it (or it had no assignee), the
-- person who did the work got no credit. Now we record who closed it.
--
-- What this does:
--   • tickets.resolved_by — the team member who moved the ticket to
--     resolved/closed. Cleared again if the ticket is reopened.
--   • A trigger fills it in automatically:
--       - a team member closes it in Work Hub → that person;
--       - closed some other way (Freshdesk sync, a client) → the assignee.
--   • Fills in tickets that are already closed: first from the Activity
--     log (who changed the status), otherwise the assignee.
--
-- Safe to run: it only ADDS a column, a function and a trigger, and fills
-- the new column. Nothing existing is changed or deleted. Run it once.
-- =====================================================================

alter table public.tickets
  add column if not exists resolved_by uuid references public.profiles (id) on delete set null;

create index if not exists tickets_resolved_by_idx on public.tickets (resolved_by, resolved_at);

-- ---------- Fill it in automatically from now on ----------
create or replace function public.tickets_resolved_by()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status in ('resolved', 'closed') and old.status not in ('resolved', 'closed') then
    -- A team member closed it → credit them. Otherwise (sync job, client) → the assignee.
    new.resolved_by := case when public.is_staff() then auth.uid() else new.assignee_id end;
  elsif new.status not in ('resolved', 'closed') then
    new.resolved_by := null;           -- reopened
  end if;
  return new;
end;
$$;

drop trigger if exists tickets_resolved_by on public.tickets;
create trigger tickets_resolved_by before update of status on public.tickets
  for each row execute function public.tickets_resolved_by();

-- ---------- Fill in tickets that are already closed ----------
-- 1) From the Activity log: the last team member who changed the status to resolved/closed.
update public.tickets t
set resolved_by = a.user_id
from (
  select distinct on (l.row_id) l.row_id, l.user_id
  from public.audit_log l
  join public.profiles p on p.id = l.user_id and p.role in ('admin', 'staff')
  where l.table_name = 'tickets'
    and l.action = 'changed'
    and l.changes -> 'status' ->> 'to' in ('resolved', 'closed')
  order by l.row_id, l.at desc
) a
where t.id::text = a.row_id
  and t.status in ('resolved', 'closed')
  and t.resolved_by is null;

-- 2) Anything left: the assignee.
update public.tickets
set resolved_by = assignee_id
where status in ('resolved', 'closed')
  and resolved_by is null;
