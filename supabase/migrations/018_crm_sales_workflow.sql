-- 018 — CRM sales dates, ownership, stage history and reliable conversions.
-- Apply before deploying the CRM screen. Existing unknown win dates stay unknown.
alter table public.deals
  add column won_at timestamptz,
  add column lost_at timestamptz,
  add column expected_close_on date,
  add column lost_reason text,
  add constraint deals_nonnegative_amount check (amount >= 0);

-- Recover only recorded transitions; created_at is not a closing date.
update public.deals d set won_at = (
  select max(a.at) from public.audit_log a where a.table_name = 'deals' and a.row_id = d.id::text
    and ((a.action = 'changed' and a.changes->'stage'->>'to' = 'won')
      or (a.action = 'added' and a.changes->>'stage' = 'won'))
) where d.stage = 'won';
update public.deals d set lost_at = (
  select max(a.at) from public.audit_log a where a.table_name = 'deals' and a.row_id = d.id::text
    and ((a.action = 'changed' and a.changes->'stage'->>'to' = 'lost')
      or (a.action = 'added' and a.changes->>'stage' = 'lost'))
) where d.stage = 'lost';

create table public.deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  from_stage public.deal_stage,
  to_stage public.deal_stage not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references public.profiles(id) on delete set null,
  reason text
);
create index deal_stage_history_deal_idx on public.deal_stage_history(deal_id, changed_at desc);
alter table public.deal_stage_history enable row level security;
grant select on public.deal_stage_history to authenticated;
revoke all on public.deal_stage_history from anon;
create policy "stage history: team reads" on public.deal_stage_history for select to authenticated
  using (public.is_staff());
-- History is written by the trigger, never by the browser.
revoke insert, update, delete on public.deal_stage_history from authenticated;

create or replace function public.stamp_deal_outcome()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    if not exists (select 1 from public.profiles where id = new.owner_id and role in ('admin', 'staff')) then
      raise exception 'Assign deals to a team member';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.won_at := case when new.stage = 'won' then now() end;
    new.lost_at := case when new.stage = 'lost' then now() end;
  else
    new.won_at := case when new.stage <> 'won' then null when old.stage <> 'won' then now() else old.won_at end;
    new.lost_at := case when new.stage <> 'lost' then null when old.stage <> 'lost' then now() else old.lost_at end;
  end if;
  if new.stage = 'lost' and (tg_op = 'INSERT' or old.stage <> 'lost')
    and nullif(btrim(new.lost_reason), '') is null then
    raise exception 'Add a reason before marking a deal lost';
  end if;
  if new.stage <> 'lost' then new.lost_reason := null; end if;
  return new;
end;
$$;
revoke all on function public.stamp_deal_outcome() from public, anon, authenticated;
create trigger stamp_deal_outcome before insert or update on public.deals
  for each row execute function public.stamp_deal_outcome();

create or replace function public.record_deal_stage()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.deal_stage_history(deal_id, to_stage, changed_by, reason)
      values (new.id, new.stage, auth.uid(), new.lost_reason);
  elsif new.stage is distinct from old.stage then
    insert into public.deal_stage_history(deal_id, from_stage, to_stage, changed_by, reason)
      values (new.id, old.stage, new.stage, auth.uid(), new.lost_reason);
  end if;
  return null;
end;
$$;
revoke all on function public.record_deal_stage() from public, anon, authenticated;
create trigger record_deal_stage after insert or update on public.deals
  for each row execute function public.record_deal_stage();

-- One automatically created quote per deal. The parent deal lock serialises retries.
alter table public.documents add column deal_id uuid references public.deals(id) on delete set null;
create unique index documents_deal_quote_idx on public.documents(deal_id) where kind = 'quote' and deal_id is not null;
create index deals_owner_followup_idx on public.deals(owner_id, next_step_on)
  where stage in ('lead', 'contacted', 'proposal_sent', 'negotiation');
create unique index contacts_primary_deal_idx on public.contacts(deal_id) where is_primary and deal_id is not null;

create or replace function public.convert_deal(p_deal_id uuid, p_make_quote boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.deals%rowtype;
  v_client uuid;
  v_quote uuid;
begin
  if auth.uid() is null or not public.is_staff() then raise exception 'Only the team can convert deals'; end if;
  if p_make_quote and not public.can('finance') then raise exception 'Finance permission is required to make a quote'; end if;
  select * into d from public.deals where id = p_deal_id for update;
  if not found then raise exception 'Deal not found'; end if;
  if d.stage not in ('negotiation', 'won') then raise exception 'Move the deal to Negotiation or Won before converting'; end if;

  v_client := d.client_id;
  if v_client is null then
    insert into public.clients(name, plan, notes)
      values (d.company, 'Project only', 'Won from the CRM pipeline' || coalesce(' (' || d.description || ')', ''))
      returning id into v_client;
  end if;
  update public.deals set stage = 'won', client_id = v_client where id = d.id;
  update public.contacts set client_id = v_client where deal_id = d.id;

  if p_make_quote then
    select id into v_quote from public.documents where deal_id = d.id and kind = 'quote';
    if v_quote is null then
      insert into public.documents(kind, client_id, deal_id, title, status, due_date)
        values ('quote', v_client, d.id, coalesce(d.description, d.company), 'draft', current_date + 14)
        returning id into v_quote;
      insert into public.document_lines(document_id, position, description, qty, unit_price)
        values (v_quote, 0, coalesce(d.description, 'Work for ' || d.company), 1, d.amount);
    end if;
  end if;
  return jsonb_build_object('client_id', v_client, 'quote_id', v_quote);
end;
$$;
revoke all on function public.convert_deal(uuid, boolean) from public, anon;
grant execute on function public.convert_deal(uuid, boolean) to authenticated;

-- Changing the primary person must be one transaction, including on retry.
create or replace function public.set_primary_deal_contact(p_contact uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_deal uuid;
begin
  if auth.uid() is null or not public.is_staff() then raise exception 'Only the team can manage contacts'; end if;
  select deal_id into v_deal from public.contacts where id = p_contact;
  if v_deal is null then raise exception 'Deal contact not found'; end if;
  perform 1 from public.deals where id = v_deal for update;
  update public.contacts set is_primary = false where deal_id = v_deal and is_primary;
  update public.contacts set is_primary = true where id = p_contact and deal_id = v_deal;
  if not found then raise exception 'Contact changed; reload and try again'; end if;
end;
$$;
revoke all on function public.set_primary_deal_contact(uuid) from public, anon;
grant execute on function public.set_primary_deal_contact(uuid) to authenticated;

-- A quote, its copied lines and the quote status change either all save or none do.
create or replace function public.convert_quote_to_invoice(p_quote uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare q public.documents%rowtype; v_invoice uuid;
begin
  if auth.uid() is null or not public.can('finance') then raise exception 'Finance permission is required'; end if;
  select * into q from public.documents where id = p_quote for update;
  if not found or q.kind <> 'quote' then raise exception 'Quote not found'; end if;
  select id into v_invoice from public.documents where from_quote_id = q.id and kind = 'invoice' order by created_at limit 1;
  if v_invoice is not null then return v_invoice; end if;
  if q.status <> 'accepted' then raise exception 'Only an accepted quote can become an invoice'; end if;
  if not exists (select 1 from public.document_lines where document_id = q.id) then raise exception 'Add quote lines before converting'; end if;
  insert into public.documents(kind, client_id, project_id, title, from_quote_id, include_vat, vat_rate, due_date)
    values ('invoice', q.client_id, q.project_id, q.title, q.id, q.include_vat, q.vat_rate, current_date + 7)
    returning id into v_invoice;
  insert into public.document_lines(document_id, position, description, qty, unit_price)
    select v_invoice, position, description, qty, unit_price from public.document_lines where document_id = q.id;
  update public.documents set status = 'invoiced' where id = q.id;
  return v_invoice;
end;
$$;
revoke all on function public.convert_quote_to_invoice(uuid) from public, anon;
grant execute on function public.convert_quote_to_invoice(uuid) to authenticated;
