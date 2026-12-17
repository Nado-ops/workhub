-- =====================================================================
-- 025 — Freshdesk two-way sync
--
-- Freshdesk tickets show up in Work Hub's Support tickets, with their whole
-- conversation, and stay up to date:
--   • Freshdesk → Work Hub: a Freshdesk automation calls Work Hub's webhook
--     every time a ticket changes; "Sync from Freshdesk" copies old tickets.
--   • Work Hub → Freshdesk: replies, internal notes, status, priority and
--     assignee changes on a Freshdesk ticket go through the Work Hub server
--     (worker/freshdesk.ts), which updates Freshdesk first.
--
-- Freshdesk already emails the client and your agents, so Work Hub does NOT
-- send its own emails or bell notifications for Freshdesk tickets (otherwise
-- every client would get two emails, and importing old tickets would send
-- hundreds).
--
-- Clients reply to Freshdesk tickets by email (as they do now), not in the
-- portal, so their reply reaches Freshdesk.
--
-- Safe to run once. Paste into Supabase → SQL Editor → Run.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Remember where a ticket / message came from
-- ---------------------------------------------------------------------
alter table public.tickets
  add column external_source text check (external_source in ('freshdesk')),  -- null = made in Work Hub
  add column external_id     text,       -- Freshdesk ticket number
  add column external_url    text,       -- link to open it in Freshdesk
  add column external_status int,        -- Freshdesk's own status code at the last sync
  add constraint tickets_external_uq unique (external_source, external_id);  -- empty for Work Hub tickets

alter table public.ticket_messages
  add column external_id     text,       -- 'fd:<conversation id>' for Freshdesk replies and notes
  add column external_author text,       -- who wrote it in Freshdesk (when they aren't a Work Hub user)
  add constraint ticket_messages_external_uq unique (external_id);

-- A Work Hub client ↔ a Freshdesk company (filled in automatically on the first ticket)
alter table public.clients add column freshdesk_company_id bigint unique;


-- ---------------------------------------------------------------------
-- 2. No Work Hub emails / deadlines / notifications for Freshdesk tickets
--    (same triggers as before, now with "only for Work Hub tickets")
-- ---------------------------------------------------------------------
drop trigger if exists tickets_deadline on public.tickets;
create trigger tickets_deadline before insert on public.tickets
  for each row when (new.external_source is null) execute function public.set_ticket_deadline();

drop trigger if exists tickets_email on public.tickets;
create trigger tickets_email after insert or update of assignee_id on public.tickets
  for each row when (new.external_source is null) execute function public.email_on_ticket();

drop trigger if exists notify_on_ticket_assign on public.tickets;
create trigger notify_on_ticket_assign after insert or update of assignee_id on public.tickets
  for each row when (new.external_source is null) execute function public.notify_on_ticket_assign();

drop trigger if exists ticket_messages_email on public.ticket_messages;
create trigger ticket_messages_email after insert on public.ticket_messages
  for each row when (new.external_id is null) execute function public.email_on_message();

drop trigger if exists notify_on_ticket_message on public.ticket_messages;
create trigger notify_on_ticket_message after insert on public.ticket_messages
  for each row when (new.external_id is null) execute function public.notify_on_ticket_message();


-- ---------------------------------------------------------------------
-- 3. Clients can't reply to Freshdesk tickets in the portal
--    (their reply would never reach Freshdesk — they reply to the email instead)
-- ---------------------------------------------------------------------
drop policy if exists "messages: client replies" on public.ticket_messages;
create policy "messages: client replies" on public.ticket_messages for insert to authenticated
  with check (not is_internal and author_id = auth.uid()
              and exists (select 1 from public.tickets t
                          where t.id = ticket_id and t.client_id = public.my_client_id()
                            and t.external_source is null));


-- ---------------------------------------------------------------------
-- 4. Freshdesk codes ↔ Work Hub words
--    Freshdesk statuses: 2 Open · 3 Pending · 4 Resolved · 5 Closed (others = your own custom ones)
--    Freshdesk priorities: 1 Low · 2 Medium · 3 High · 4 Urgent
-- ---------------------------------------------------------------------
create or replace function public.fd_status_to_wh(p int) returns public.ticket_status
language sql immutable set search_path = '' as $$
  select case p when 2 then 'open' when 3 then 'waiting_on_client' when 4 then 'resolved' when 5 then 'closed'
                else 'in_progress' end::public.ticket_status
$$;

create or replace function public.fd_priority_to_wh(p int) returns public.ticket_priority
language sql immutable set search_path = '' as $$
  select case p when 1 then 'low' when 3 then 'high' when 4 then 'urgent' else 'normal' end::public.ticket_priority
$$;


-- ---------------------------------------------------------------------
-- 5. Save tickets from Freshdesk (called ONLY by the Work Hub server,
--    with the service_role key — never from the browser)
--
--    p_items = a list of tickets, each:
--    { id, url, subject, description, status, priority, created_at, updated_at, due_by,
--      company_id, company_name, requester_email, responder_email,
--      messages: [{ id, body, private, author_email, author_name, created_at }] }
-- ---------------------------------------------------------------------
create or replace function public.freshdesk_save_tickets(p_items jsonb)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  msg jsonb;
  t public.tickets%rowtype;
  v_client uuid;
  v_assignee uuid;
  v_author uuid;
  v_fd_status int;
  v_domain text;
  v_saved int := 0;
  -- Email domains that many unrelated people share, so they can't identify a company
  free_mail constant text[] := array['gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','yahoo.com',
                                     'icloud.com','me.com','aol.com','proton.me','protonmail.com','webmail.co.za',
                                     'mweb.co.za','telkomsa.net','vodamail.co.za','iafrica.com'];
begin
  for item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_fd_status := (item->>'status')::int;

    -- Who is it assigned to in Freshdesk? A Work Hub team member with the same email, if any.
    select id into v_assignee from public.profiles
     where role in ('admin', 'staff') and lower(email) = lower(item->>'responder_email') limit 1;

    select * into t from public.tickets
     where external_source = 'freshdesk' and external_id = item->>'id' for update;

    if not found then
      -- Which Work Hub client? Try, in order:
      -- 1. the Freshdesk company we linked before
      select id into v_client from public.clients
       where freshdesk_company_id = nullif(item->>'company_id', '')::bigint;
      -- 2. a client login with the requester's exact email
      if v_client is null then
        select client_id into v_client from public.profiles
         where role = 'client' and client_id is not null and lower(email) = lower(item->>'requester_email') limit 1;
      end if;
      -- 3. a client with the same name as the Freshdesk company (and link them for next time)
      if v_client is null and nullif(item->>'company_name', '') is not null then
        select id into v_client from public.clients
         where lower(btrim(name)) = lower(btrim(item->>'company_name')) order by created_at limit 1;
        if v_client is not null and nullif(item->>'company_id', '') is not null then
          update public.clients set freshdesk_company_id = (item->>'company_id')::bigint
           where id = v_client and freshdesk_company_id is null;
        end if;
      end if;
      -- 4. a client login with the same company email domain (not gmail etc.)
      if v_client is null then
        v_domain := lower(split_part(item->>'requester_email', '@', 2));
        if v_domain <> '' and not (v_domain = any (free_mail)) then
          select client_id into v_client from public.profiles
           where role = 'client' and client_id is not null and lower(split_part(email, '@', 2)) = v_domain limit 1;
        end if;
      end if;
      -- 5. a new client for this Freshdesk company
      if v_client is null and nullif(item->>'company_name', '') is not null then
        insert into public.clients (name, notes, freshdesk_company_id)
        values (item->>'company_name', 'Added automatically from Freshdesk', nullif(item->>'company_id', '')::bigint)
        returning id into v_client;
      end if;
      -- 6. nothing matched: park it under "Freshdesk – no company" (move it to the right client in Work Hub)
      if v_client is null then
        select id into v_client from public.clients where name = 'Freshdesk – no company' limit 1;
        if v_client is null then
          insert into public.clients (name, notes)
          values ('Freshdesk – no company', 'Freshdesk tickets from people without a company. Open each ticket and choose the right client.')
          returning id into v_client;
        end if;
      end if;

      insert into public.tickets (client_id, title, description, priority, status, assignee_id, created_by,
                                  due_at, created_at, updated_at, resolved_at,
                                  external_source, external_id, external_url, external_status)
      values (v_client, coalesce(nullif(item->>'subject', ''), '(no subject)'), item->>'description',
              public.fd_priority_to_wh((item->>'priority')::int), public.fd_status_to_wh(v_fd_status),
              v_assignee, null, (item->>'due_by')::timestamptz,
              coalesce((item->>'created_at')::timestamptz, now()), coalesce((item->>'updated_at')::timestamptz, now()),
              case when v_fd_status in (4, 5) then coalesce((item->>'updated_at')::timestamptz, now()) end,
              'freshdesk', item->>'id', item->>'url', v_fd_status)
      returning * into t;
    else
      -- Freshdesk is the master copy for these fields. Status only changes when Freshdesk's status
      -- changed, so a Work Hub-only status like "In progress" isn't undone by every sync.
      update public.tickets set
        title           = coalesce(nullif(item->>'subject', ''), title),
        description     = coalesce(item->>'description', description),
        priority        = public.fd_priority_to_wh((item->>'priority')::int),
        status          = case when external_status is distinct from v_fd_status then public.fd_status_to_wh(v_fd_status) else status end,
        assignee_id     = v_assignee,
        due_at          = coalesce((item->>'due_by')::timestamptz, due_at),
        external_url    = coalesce(item->>'url', external_url),
        external_status = v_fd_status
      where id = t.id;
    end if;

    -- Replies and notes: add the ones Work Hub doesn't have yet
    for msg in select value from jsonb_array_elements(coalesce(item->'messages', '[]'::jsonb)) loop
      select id into v_author from public.profiles where lower(email) = lower(msg->>'author_email') limit 1;
      insert into public.ticket_messages (ticket_id, author_id, body, is_internal, created_at, external_id, external_author)
      values (t.id, v_author, coalesce(nullif(msg->>'body', ''), '(empty message)'), coalesce((msg->>'private')::boolean, false),
              coalesce((msg->>'created_at')::timestamptz, now()), 'fd:' || (msg->>'id'),
              coalesce(nullif(msg->>'author_name', ''), msg->>'author_email'))
      on conflict (external_id) do nothing;
    end loop;

    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end;
$$;

revoke all on function public.freshdesk_save_tickets(jsonb) from public, anon, authenticated;
grant execute on function public.freshdesk_save_tickets(jsonb) to service_role;
