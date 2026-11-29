-- Keep a document and its lines in one transaction. A failed line must not
-- erase the previous draft or leave an empty invoice behind.
create or replace function public.save_document(
  p_id uuid, p_kind public.doc_kind, p_client uuid, p_title text,
  p_due_date date, p_include_vat boolean, p_lines jsonb, p_send boolean default false
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  d public.documents%rowtype;
  item jsonb;
  line_qty numeric;
  line_price numeric;
  v_position int := 0;
begin
  if auth.uid() is null or not public.can('finance') then raise exception 'Finance permission is required'; end if;
  if p_id is null or p_client is null or p_kind is null then raise exception 'Choose a client and document type'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then raise exception 'Add document items'; end if;
  if jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 200 then raise exception 'Add between 1 and 200 items'; end if;
  for item in select value from jsonb_array_elements(p_lines) loop
    line_qty := (item->>'qty')::numeric;
    line_price := (item->>'unit_price')::numeric;
    if nullif(btrim(item->>'description'), '') is null or line_qty is null or line_qty <= 0
       or line_price is null or line_price < 0
       or line_qty::text in ('NaN', 'Infinity', '-Infinity')
       or line_price::text in ('NaN', 'Infinity', '-Infinity') then
      raise exception 'Each item needs a description, a positive quantity and a price of zero or more';
    end if;
  end loop;

  select * into d from public.documents where id = p_id for update;
  if found then
    if d.status <> 'draft' then raise exception 'This document was already sent. Reload Finance to view it.'; end if;
    update public.documents set kind = p_kind, client_id = p_client,
      title = coalesce(nullif(btrim(p_title), ''), p_lines->0->>'description'),
      due_date = p_due_date, include_vat = coalesce(p_include_vat, true)
      where id = p_id;
    delete from public.document_lines where document_id = p_id;
  else
    -- The screen retains this ID across retries, preventing duplicate drafts.
    insert into public.documents(id, kind, client_id, title, due_date, include_vat)
      values (p_id, p_kind, p_client, coalesce(nullif(btrim(p_title), ''), p_lines->0->>'description'),
        p_due_date, coalesce(p_include_vat, true));
  end if;
  for item in select value from jsonb_array_elements(p_lines) loop
    insert into public.document_lines(document_id, position, description, qty, unit_price)
      values (p_id, v_position, btrim(item->>'description'), (item->>'qty')::numeric, (item->>'unit_price')::numeric);
    v_position := v_position + 1;
  end loop;
  -- Email triggers see the complete final total, after all lines have saved.
  if p_send then update public.documents set status = 'sent', sent_at = now() where id = p_id; end if;
  return p_id;
end;
$$;
revoke all on function public.save_document(uuid, public.doc_kind, uuid, text, date, boolean, jsonb, boolean) from public, anon;
grant execute on function public.save_document(uuid, public.doc_kind, uuid, text, date, boolean, jsonb, boolean) to authenticated;
