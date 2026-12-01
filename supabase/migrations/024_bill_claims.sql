-- =====================================================================
-- 024 — Bill a staff claim to the client
--
-- When someone spent money for a client (fuel to their office, software
-- for their site), Finance can now add that claim to the client's invoice
-- with one click. It goes on the client's newest DRAFT invoice, or a new
-- draft invoice is made if there isn't one. The claim remembers which
-- invoice it went on (claims.billed_invoice_id) so it can't be billed twice.
--
-- Safe to run once. Paste into Supabase → SQL Editor → Run.
-- =====================================================================

create or replace function public.bill_claim_to_invoice(p_claim uuid)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  c public.claims%rowtype;
  v_invoice uuid;
  v_position int;
begin
  -- Only admins and people with the Finance power (RLS also checks this)
  if auth.uid() is null or not public.can('finance') then
    raise exception 'Finance permission is required';
  end if;

  -- Lock the claim so two clicks can't bill it twice
  select * into c from public.claims where id = p_claim for update;
  if not found then raise exception 'Claim not found'; end if;
  if c.client_id is null then raise exception 'This claim is internal, so there is no client to bill'; end if;
  if c.status not in ('approved', 'paid_back') then raise exception 'Approve the claim before billing it'; end if;
  if c.billed_invoice_id is not null then raise exception 'This claim is already on an invoice'; end if;

  -- Use the client's newest draft invoice, or start a new one
  select id into v_invoice from public.documents
   where kind = 'invoice' and client_id = c.client_id and status = 'draft'
   order by created_at desc limit 1
   for update;

  if v_invoice is null then
    insert into public.documents (kind, client_id, title, due_date)
    values ('invoice', c.client_id, 'Costs paid on your behalf', current_date + 30)
    returning id into v_invoice;
  end if;

  select coalesce(max(position) + 1, 0) into v_position
    from public.document_lines where document_id = v_invoice;

  insert into public.document_lines (document_id, position, description, qty, unit_price)
  values (v_invoice, v_position, c.category || ': ' || c.description, 1, c.amount);

  update public.claims set billed_invoice_id = v_invoice where id = c.id;
  return v_invoice;
end;
$$;

revoke all on function public.bill_claim_to_invoice(uuid) from public, anon;
grant execute on function public.bill_claim_to_invoice(uuid) to authenticated;
