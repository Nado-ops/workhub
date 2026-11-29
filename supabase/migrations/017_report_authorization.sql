-- Deny report access when the current account has no assigned client.

create or replace function public.client_month_report(p_client uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  m_start timestamptz := date_trunc('month', p_month::timestamptz);
  m_end   timestamptz := date_trunc('month', p_month::timestamptz) + interval '1 month';
  c       public.clients%rowtype;
begin
  if (public.is_staff() or p_client = public.my_client_id()) is not true then
    raise exception 'Not allowed';
  end if;
  select * into c from public.clients where id = p_client;
  if not found then
    raise exception 'Client not found';
  end if;

  return jsonb_build_object(
    'client', jsonb_build_object('name', c.name, 'plan', c.plan, 'support_hours', c.support_hours_per_month),
    'month', to_char(m_start, 'YYYY-MM'),

    'tickets', jsonb_build_object(
      'opened',   (select count(*) from public.tickets where client_id = p_client and created_at >= m_start and created_at < m_end),
      'resolved', (select count(*) from public.tickets where client_id = p_client and resolved_at >= m_start and resolved_at < m_end),
      'resolved_on_time', (select count(*) from public.tickets where client_id = p_client and resolved_at >= m_start and resolved_at < m_end
                                                               and (due_at is null or resolved_at <= due_at)),
      'open_now', (select count(*) from public.tickets where client_id = p_client and status not in ('resolved', 'closed')),
      'list', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', t.id, 'title', t.title, 'status', t.status, 'priority', t.priority,
                 'created_at', t.created_at, 'resolved_at', t.resolved_at) order by t.created_at), '[]'::jsonb)
               from public.tickets t
               where t.client_id = p_client
                 and ((t.created_at >= m_start and t.created_at < m_end) or (t.resolved_at >= m_start and t.resolved_at < m_end)))
    ),

    'support', (select jsonb_build_object(
                  'sessions', count(*),
                  'minutes',  coalesce(round(sum(extract(epoch from (ended_at - started_at)) / 60)), 0))
                from public.remote_sessions
                where client_id = p_client and ended_at is not null and started_at >= m_start and started_at < m_end),

    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'name', p.name, 'phase', p.phase, 'progress', p.progress, 'status', p.status,
                   'due_date', p.due_date, 'waiting_on_client', p.waiting_on_client) order by p.created_at), '[]'::jsonb)
                 from public.projects p
                 where p.client_id = p_client and (p.status <> 'done' or p.created_at >= m_start)),

    'billing', jsonb_build_object(
      'invoiced', (select coalesce(sum(dt.total), 0) from public.documents d join public.document_totals dt on dt.document_id = d.id
                   where d.client_id = p_client and d.kind = 'invoice' and d.status in ('sent', 'paid')
                     and d.issue_date >= m_start::date and d.issue_date < m_end::date),
      'paid',     (select coalesce(sum(dt.total), 0) from public.documents d join public.document_totals dt on dt.document_id = d.id
                   where d.client_id = p_client and d.kind = 'invoice' and d.paid_at >= m_start and d.paid_at < m_end),
      'outstanding', (select coalesce(sum(dt.total), 0) from public.documents d join public.document_totals dt on dt.document_id = d.id
                      where d.client_id = p_client and d.kind = 'invoice' and d.status = 'sent'),
      'invoices', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', d.id, 'number', d.number, 'title', d.title, 'status', d.status,
                     'issue_date', d.issue_date, 'due_date', d.due_date, 'total', dt.total) order by d.issue_date), '[]'::jsonb)
                   from public.documents d join public.document_totals dt on dt.document_id = d.id
                   where d.client_id = p_client and d.kind = 'invoice' and d.status in ('sent', 'paid')
                     and d.issue_date >= m_start::date and d.issue_date < m_end::date)
    )
  );
end;
$$;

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
  if (team or p_client = public.my_client_id()) is not true then raise exception 'Not allowed'; end if;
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
