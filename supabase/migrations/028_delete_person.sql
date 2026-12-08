-- =====================================================================
-- 028 — Permanently delete a removed person (Team & settings → Removed people → "Delete permanently")
--
-- What it does, in one go (all or nothing):
--   • Deletes their login and profile. Through the existing links that also deletes everything that
--     is THEIRS: leave, timesheets, claims, HR records, study library and reminders, notifications,
--     vault access.
--   • Shared work they touched (tickets, projects, tasks, deals, invoices…) is NOT deleted, because it
--     belongs to clients and the business. Their name is simply taken off it (it shows as nobody).
--   • Clears them out of the activity log and the email log, so no copy of their details is left.
--   • Writes one line to the activity log: "Permanently deleted a person", with no personal details.
--
-- Rules: admins only, never yourself, and only someone already under "Removed people".
-- Their files (receipts, HR documents, study files) are removed by the Work Hub server just before this runs.
--
-- Safe to run: it only adds a new function. Paste it into the Supabase SQL Editor and press Run.
-- =====================================================================

create or replace function public.admin_delete_person(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_email   text;
  v_blocked timestamptz;
  v_log_from bigint;
begin
  if not public.is_admin() then
    raise exception 'Only admins can delete people';
  end if;
  if p_user = auth.uid() then
    raise exception 'You can’t delete yourself';
  end if;

  select email, access_blocked_until into v_email, v_blocked from public.profiles where id = p_user;
  if not found then
    raise exception 'That person isn’t in Work Hub any more';
  end if;
  if v_blocked is null or v_blocked <= now() then
    raise exception 'Remove their access first. Only people under "Removed people" can be deleted';
  end if;

  -- Remember where the activity log is now: everything written from here on is a copy of their data.
  select coalesce(max(id), 0) into v_log_from from public.audit_log;

  -- Deleting the login deletes the profile, which deletes (or unlinks) everything else.
  delete from auth.users where id = p_user;

  -- Activity log: the copies just made, what they did, and every past change to their records.
  delete from public.audit_log
   where id > v_log_from
      or user_id = p_user
      or row_id = p_user::text
      or changes::text like '%' || p_user::text || '%';

  -- Email log: emails sent to them.
  if v_email is not null then
    delete from public.email_log where lower(v_email) = any (select lower(e) from unnest(to_emails) e);
  end if;

  -- One trace that a deletion happened, with nothing about who it was.
  insert into public.audit_log (user_id, table_name, row_id, label, action, changes)
  values (auth.uid(), 'profiles', null, 'Permanently deleted a person', 'deleted', null);
end;
$$;

revoke all on function public.admin_delete_person(uuid) from public, anon;
grant execute on function public.admin_delete_person(uuid) to authenticated;
