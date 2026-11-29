-- Run after migrations 001–021. All fixtures and queued emails roll back.
-- Success returns one row; any failed assertion aborts the transaction.
begin;
set local request.jwt.claim.sub = '';
do $$
<<workflow>>
declare
  admin_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
  client_user uuid := gen_random_uuid();
  pending_user uuid := gen_random_uuid();
  client_a uuid;
  client_b uuid;
  deal_id uuid;
  contact_a uuid;
  contact_b uuid;
  doc_id uuid := gen_random_uuid();
  invoice_id uuid;
  result_a jsonb;
  result_b jsonb;
  v_count int;
begin
  insert into auth.users(id, email, raw_user_meta_data, raw_app_meta_data)
    select u, 'workhub-test-' || u || '@example.invalid', '{"full_name":"Workflow test"}'::jsonb, '{}'::jsonb
    from unnest(array[admin_id, staff_id, client_user, pending_user]) u;
  update public.profiles set role = 'admin', email_notifications = false where id = admin_id;
  update public.profiles set role = 'staff', email_notifications = false where id = staff_id;
  update public.profiles set email_notifications = false where id in (client_user, pending_user);
  insert into public.clients(name) values ('Workflow test A') returning id into client_a;
  insert into public.clients(name) values ('Workflow test B') returning id into client_b;
  update public.profiles set client_id = client_a where id = client_user;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  execute 'set local role authenticated';

  insert into public.deals(company, amount, stage, owner_id)
    values ('Workflow test sale', 100, 'negotiation', admin_id) returning id into deal_id;
  result_a := public.convert_deal(deal_id, true);
  result_b := public.convert_deal(deal_id, true);
  if result_a <> result_b or result_a->>'quote_id' is null then raise exception 'Deal conversion is not retry safe'; end if;
  if not exists (select 1 from public.deals where id = deal_id and won_at is not null and stage = 'won') then
    raise exception 'Won date was not recorded';
  end if;
  begin
    update public.deals set stage = 'lost' where id = deal_id;
    raise exception 'FAIL: a lost deal did not require a reason';
  exception when others then
    if sqlerrm <> 'Add a reason before marking a deal lost' then raise; end if;
  end;
  update public.deals set stage = 'lost', lost_reason = 'Test reason' where id = deal_id;
  update public.deals set stage = 'lead' where id = deal_id;
  if not exists (select 1 from public.deals where id = deal_id and lost_at is null and won_at is null and lost_reason is null) then
    raise exception 'Reopening did not clear the old outcome';
  end if;
  select count(*) into v_count from public.deal_stage_history h where h.deal_id = workflow.deal_id;
  if v_count <> 4 then raise exception 'Stage history is incomplete'; end if;

  insert into public.contacts(deal_id, full_name, is_primary) values (deal_id, 'First test contact', true) returning id into contact_a;
  insert into public.contacts(deal_id, full_name) values (deal_id, 'Second test contact') returning id into contact_b;
  perform public.set_primary_deal_contact(contact_b);
  if not exists (select 1 from public.contacts where id = contact_b and is_primary)
    or exists (select 1 from public.contacts where id = contact_a and is_primary) then
    raise exception 'Main contact was not switched atomically';
  end if;

  perform public.save_document(doc_id, 'quote', client_a, 'Original draft', current_date + 7, true,
    '[{"description":"Test work","qty":2,"unit_price":50}]'::jsonb, false);
  perform public.save_document(doc_id, 'quote', client_a, 'Original draft', current_date + 7, true,
    '[{"description":"Test work","qty":2,"unit_price":50}]'::jsonb, false);
  if (select count(*) from public.document_lines where document_id = doc_id) <> 1 then
    raise exception 'Retry duplicated document lines';
  end if;
  begin
    -- Force a failure after the draft update and old-line deletion. Everything must revert.
    perform public.save_document(doc_id, 'quote', client_a, 'Must roll back', current_date, true,
      '[{"description":"Too large","qty":1,"unit_price":1000000000000000000000000000000}]'::jsonb, false);
    raise exception 'FAIL: overflow did not fail';
  exception when numeric_value_out_of_range then null;
  end;
  if (select title from public.documents where id = doc_id) <> 'Original draft'
    or (select total from public.document_totals where document_id = doc_id) <> 115 then
    raise exception 'Failed save changed the existing draft or its lines';
  end if;
  update public.documents set status = 'accepted' where id = doc_id;
  invoice_id := public.convert_quote_to_invoice(doc_id);
  if invoice_id <> public.convert_quote_to_invoice(doc_id) then raise exception 'Retry created a second invoice'; end if;
  if (select total from public.document_totals where document_id = invoice_id) <> 115
    or (select status from public.documents where id = doc_id) <> 'invoiced' then
    raise exception 'Quote conversion lost lines or did not update the quote';
  end if;
  insert into public.leave_requests(user_id, type, start_date, end_date, days, status)
    values (staff_id, 'annual', current_date, current_date, 1, 'approved');

  -- A client gets their own reports and no internal sales or other-client finance.
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', client_user::text, true);
  execute 'set local role authenticated';
  result_a := public.client_work_report(client_a, current_date - 1, current_date);
  if result_a->'tasks' <> '[]'::jsonb then raise exception 'Client report exposed internal tasks'; end if;
  perform public.client_month_report(client_a, current_date);
  begin
    perform public.client_work_report(client_b, current_date - 1, current_date);
    raise exception 'FAIL: client read another company work report';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin
    perform public.client_month_report(client_b, current_date);
    raise exception 'FAIL: client read another company monthly report';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  if exists (select 1 from public.deals) or exists (select 1 from public.team_absences) then
    raise exception 'Client can read internal CRM or team absence data';
  end if;
  if exists (select 1 from public.documents where client_id <> client_a) then raise exception 'Client finance isolation failed'; end if;
  begin
    perform public.save_document(gen_random_uuid(), 'invoice', client_a, 'Forbidden', current_date, true,
      '[{"description":"Test","qty":1,"unit_price":1}]'::jsonb, false);
    raise exception 'FAIL: client could create an invoice';
  exception when others then if sqlerrm <> 'Finance permission is required' then raise; end if; end;

  -- An invited account without a company must fail closed (SQL NULL is not approval).
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', pending_user::text, true);
  execute 'set local role authenticated';
  begin
    perform public.client_work_report(client_a, current_date - 1, current_date);
    raise exception 'FAIL: unassigned account read a work report';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin
    perform public.client_month_report(client_a, current_date);
    raise exception 'FAIL: unassigned account read a monthly report';
  exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  execute 'set local role authenticated';
  perform public.client_work_report(client_a, current_date - 1, current_date);
  if not exists (select 1 from public.team_absences where user_id = staff_id) then
    raise exception 'Staff cannot see approved absence dates';
  end if;
  begin
    perform public.convert_quote_to_invoice(doc_id);
    raise exception 'FAIL: staff without Finance converted a quote';
  exception when others then if sqlerrm <> 'Finance permission is required' then raise; end if; end;

  if has_function_privilege('anon', 'public.emails_for_role(public.app_role)', 'execute')
    or has_function_privilege('authenticated', 'public.emails_for_client(uuid)', 'execute') then
    raise exception 'Internal email recipient lists are publicly callable';
  end if;
  execute 'reset role';
end;
$$;
rollback;
select 'Passed: CRM conversion/retry, lost reason/history, main contact, atomic draft save/rollback, invoice retry, staff permissions, own-client reports and cross-client isolation' as result;
