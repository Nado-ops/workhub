-- Email recipient lists and templates are internal trigger helpers, not public RPCs.
-- Triggers run as their owner and retain access after these client grants are removed.
revoke execute on function public.emails_for_client(uuid) from public, anon, authenticated;
revoke execute on function public.emails_for_role(public.app_role) from public, anon, authenticated;
revoke execute on function public.email_layout(text, text, text, text) from public, anon, authenticated;

-- Share only approved absence dates with the team. The view itself follows the
-- caller's permissions; the narrowly scoped function deliberately reads across HR rows.
create or replace function public.team_absence_dates()
returns table (user_id uuid, full_name text, start_date date, end_date date)
language sql stable security definer set search_path = ''
as $$
  select l.user_id, p.full_name, l.start_date, l.end_date
  from public.leave_requests l join public.profiles p on p.id = l.user_id
  where auth.uid() is not null and public.is_staff() and l.status = 'approved'
$$;
revoke execute on function public.team_absence_dates() from public, anon;
grant execute on function public.team_absence_dates() to authenticated;

create or replace view public.team_absences with (security_invoker = true) as
  select user_id, full_name, start_date, end_date from public.team_absence_dates();
revoke all on public.team_absences from public, anon;
grant select on public.team_absences to authenticated;
