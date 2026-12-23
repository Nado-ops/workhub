-- TO ELEVATE: put everything done so far, and everything still open, in its project.
--
-- Run this AFTER 035_project_pages.sql, in the Supabase SQL Editor.
--   * Finds the To Elevate client and its "TO ELEVATE Portal" project (creates the project if it isn't there).
--   * Adds the checklist (work done, open and blocked), the links, the decisions and the how-to steps.
--   * Finished work is shown to the client in their portal; everything still open is team-only.
-- Safe to run again: anything already in the list (same title) is left exactly as it is.
-- No passwords or keys in here.

do $$
declare
  v_client  uuid;
  v_project uuid;
  v_count   int;
  v_base    int;
begin
  -- 1. The client: there must be exactly one with "elevate" in its name
  select count(*) into v_count from public.clients where name ilike '%elevate%';
  if v_count <> 1 then
    raise exception 'Expected one client with "elevate" in the name, found %. Nothing was added.', v_count;
  end if;
  select id into v_client from public.clients where name ilike '%elevate%';

  -- 2. The project (an earlier version of this list made it without a client, so link it if needed)
  select id into v_project from public.projects
  where lower(btrim(name)) = 'to elevate portal' and (client_id = v_client or client_id is null)
  order by client_id nulls last, created_at limit 1;

  if v_project is null then
    insert into public.projects (client_id, name, type, phase, status)
    values (v_client, 'TO ELEVATE Portal', 'Nova SIS', 'build', 'active')
    returning id into v_project;
  else
    update public.projects set client_id = v_client where id = v_project and client_id is null;
  end if;

  update public.projects
     set summary = 'One portal for sign-ups, payments, certificates and reporting, with the TO ELEVATE website and email behind it.'
   where id = v_project and summary is null;

  -- 3. The checklist. Finished work is marked "show to client".
  insert into public.project_items (project_id, position, area, title, status, done_on, waiting_on, notes, client_visible)
  select v_project, x.pos, x.area, x.title, x.status, x.done_on::date, x.waiting_on, x.notes, x.status = 'done'
  from (values
    (1, 'Planning', 'Work out the participant journey for Mel', 'done', null, null, 'A proposal of each step a participant goes through, for Mel to read over the holidays.'),
    (2, 'Planning', 'Decide what the Elevate Portal must do', 'done', null, null, 'One portal for everything: participant history, payments, certificates, memberships and reporting.'),
    (3, 'Planning', 'Agree the portal roles', 'done', null, null, 'Administrator, Manager, Finance, Facilitator and Marketing.'),
    (4, 'Hosting and Cloudflare', 'First version of the portal online for testing', 'done', '2026-12-18', null, 'Hosted on Nadeem''s own Cloudflare account while it was being built.'),
    (5, 'Hosting and Cloudflare', 'Give the portal its own code repository', 'done', '2026-12-19', null, 'Moved out of the Nova project, with a main and a dev branch.'),
    (6, 'Hosting and Cloudflare', 'Create a separate Cloudflare account for TO ELEVATE', 'done', null, null, 'So TO ELEVATE stands on its own.'),
    (7, 'Hosting and Cloudflare', 'Move the portal from the first Cloudflare account to the TO ELEVATE one', 'done', '2026-12-22', null, 'Live in the TO ELEVATE account.'),
    (8, 'Hosting and Cloudflare', 'Add the "administration" subdomain to the portal', 'done', '2026-12-22', null, 'Added as a custom domain on the Cloudflare worker, under Domains and Routes.'),
    (9, 'Hosting and Cloudflare', 'Move the website tele.org.za to Cloudflare', 'done', '2026-12-22', null, 'It was on cPanel with WordPress. The new site is live on Cloudflare.'),
    (10, 'Hosting and Cloudflare', 'Move the portal''s database to TO ELEVATE', 'waiting', null, 'Finance', 'The $20 for the database, once back at the office. After the portal fixes.'),
    (11, 'Hosting and Cloudflare', 'Move the website code into its own repository', 'todo', null, null, 'Once everything is up and running.'),
    (12, 'Email and Microsoft 365', 'Add tele.org.za to the Microsoft 365 tenant', 'done', '2026-12-23', null, 'Added to TOGI''s tenant and verified through Cloudflare. The domain shows Healthy.'),
    (13, 'Email and Microsoft 365', 'Set up the email DNS records in Cloudflare', 'done', '2026-12-23', null, 'Added MX, SPF, autodiscover, enterpriseregistration and enterpriseenrollment. Removed the old MX record and two old autodiscover records.'),
    (14, 'Email and Microsoft 365', 'Create the shared mailbox admin@tele.org.za', 'done', '2026-12-23', null, 'For Resend and other admin sign-ups.'),
    (15, 'Email and Microsoft 365', 'Open admin@tele.org.za from the TOGI Outlook', 'waiting', null, 'Microsoft', 'Access to a new shared mailbox takes a while to come through. Try again after about 30 minutes.'),
    (16, 'Resend', 'Confirm the Resend account for admin@tele.org.za', 'waiting', null, 'Microsoft', 'Signed up. The verification email is in the shared mailbox, so that has to open first.'),
    (17, 'Resend', 'Add tele.org.za as a domain in Resend', 'todo', null, null, 'Copy its records into Cloudflare, then verify. Leave the Microsoft MX record alone.'),
    (18, 'Resend', 'Turn on email sending (Resend key) on the Emails page', 'todo', null, null, 'After the domain is verified. Send a test email.'),
    (19, 'Portal', 'TO ELEVATE navy and gold colours', 'done', null, null, null),
    (20, 'Portal', 'Certificates and badges issued automatically', 'done', null, null, null),
    (21, 'Portal', 'Facilitator and manager signatures on certificates', 'done', null, null, null),
    (22, 'Portal', 'Paystack payment links and webhook', 'done', null, null, null),
    (23, 'Portal', 'New dashboard: outcomes chart, who owes, latest payments', 'done', null, null, null),
    (24, 'Portal', 'Webinar sign-up links that pick the webinar', 'done', null, null, null),
    (25, 'Check in the live portal', 'Pay link in the approval email', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off.'),
    (26, 'Check in the live portal', 'Apply page colours and TOGI logo', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off.'),
    (27, 'Check in the live portal', 'Sign-up form editor', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off. Mel must be able to change the questions herself for each webinar or course.'),
    (28, 'Check in the live portal', 'Marketing library', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off.'),
    (29, 'Check in the live portal', 'Certificate designer', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off.'),
    (30, 'Check in the live portal', 'Help desk: Get help form, tickets and email replies', 'doing', null, null, 'Built. Check it works in the live portal, then tick it off.'),
    (31, 'Payments', 'Get the Paystack keys and add them in Cloudflare', 'waiting', null, 'Finance', 'They go in as Cloudflare secrets.'),
    (32, 'Payments', 'EFT payments: bank details, upload link and a "to check" list for finance', 'todo', null, null, 'After the portal layout is fixed.'),
    (33, 'Sign-ups', 'Sign-up form for people without an employer or company', 'todo', null, null, null),
    (34, 'Sign-ups', 'Add each webinar''s joining link', 'todo', null, null, 'Then test the whole flow, from sign-up to getting the link.'),
    (35, 'Participants and courses', 'Participant statuses: Active, Alumni and Archived', 'todo', null, null, 'Nothing is deleted and archived people stay searchable. Mel archives by hand from a "suggest archive" list.'),
    (36, 'Participants and courses', 'Participant codes, like TE-2026-0001', 'todo', null, null, 'The code stays with the person for life. The intake goes on each enrolment.'),
    (37, 'Participants and courses', 'Intakes named by course date', 'todo', null, null, 'The last sign-up day is the day before.'),
    (38, 'Participants and courses', 'Course categories and courses that pull through to Moodle', 'todo', null, null, null),
    (39, 'Certificates and reporting', 'Fix badges not showing', 'todo', null, null, 'Raised by Mel.'),
    (40, 'Certificates and reporting', 'Pie chart of participants by province', 'todo', null, null, 'Asked for by Mel.'),
    (41, 'Certificates and reporting', 'Plan certificates, reporting and the verification portal', 'todo', null, null, null),
    (42, 'Website', 'Build the SLP 03 page', 'done', null, null, 'Test version made for Mel to approve.'),
    (43, 'Website', 'SLP 03: Grant''s photo and bio', 'waiting', null, 'Mel', null),
    (44, 'Website', 'SLP 04 details for the website card', 'waiting', null, 'Mel', null),
    (45, 'Website', 'Survey and registration page live on the website', 'todo', null, null, 'After the testers.'),
    (46, 'Website', 'Point the Register buttons at the portal sign-up links', 'todo', null, null, null),
    (47, 'Website', 'TOGI logo as the website''s favicon', 'todo', null, null, null),
    (48, 'Set-up and handover', 'Users and roles: deploy the Supabase functions', 'todo', null, null, null),
    (49, 'Set-up and handover', 'Management document: flow, database and what each module does', 'todo', null, null, null),
    (50, 'Set-up and handover', 'Run through the whole portal', 'todo', null, null, null),
    (51, 'Set-up and handover', 'App review, then security check', 'todo', null, null, null),
    (52, 'Set-up and handover', 'Give testers their logins', 'todo', null, null, null),
    (53, 'Set-up and handover', 'Demo the portal to Mel', 'todo', null, null, null),
    (54, 'Later', 'Participant portal', 'todo', null, null, 'Achievements and certificate downloads.'),
    (55, 'Later', 'Company memberships and a company portal', 'todo', null, null, 'Mel sets the discount.'),
    (56, 'Later', 'Events by province: notify, RSVP list and check-in', 'todo', null, null, null),
    (57, 'Later', 'Applications for QCTO and vendor courses', 'todo', null, null, 'Microsoft and AWS.')
  ) as x(pos, area, title, status, done_on, waiting_on, notes)
  where not exists (
    select 1 from public.project_items i where i.project_id = v_project and i.title = x.title
  );
  get diagnostics v_count = row_count;

  -- Finished before we kept dates: leave the date empty (shows as "Earlier") instead of pretending it was today
  if v_count > 0 then
    update public.project_items set done_on = null
    where project_id = v_project and title in (
      'Work out the participant journey for Mel',
      'Decide what the Elevate Portal must do',
      'Agree the portal roles',
      'Create a separate Cloudflare account for TO ELEVATE',
      'TO ELEVATE navy and gold colours',
      'Certificates and badges issued automatically',
      'Facilitator and manager signatures on certificates',
      'Paystack payment links and webhook',
      'New dashboard: outcomes chart, who owes, latest payments',
      'Webinar sign-up links that pick the webinar',
      'Build the SLP 03 page'
    );
  end if;

  -- Links
  insert into public.project_resources (project_id, kind, label, url, note)
  select v_project, x.kind, x.label, x.url, x.note
  from (values
    ('Live site', 'TO ELEVATE website', 'https://tele.org.za', null),
    ('Live site', 'Elevate Portal (live)', 'https://administration.tele.org.za', 'In the TO ELEVATE Cloudflare account'),
    ('Live site', 'Elevate Portal (first test version)', 'https://elevateportal.nadeemariefdien374.workers.dev', 'On the first Cloudflare account'),
    ('Code', 'Elevate Portal code', 'https://github.com/Nado-ops/elevate-portal', 'main and dev branches'),
    ('Dashboard', 'Cloudflare', 'https://dash.cloudflare.com', 'Use the TO ELEVATE account'),
    ('Dashboard', 'Microsoft 365 admin centre', 'https://admin.microsoft.com', 'TOGI tenant'),
    ('Dashboard', 'Resend', 'https://resend.com/domains', 'Account: admin@tele.org.za'),
    ('Dashboard', 'Supabase', 'https://supabase.com/dashboard', 'Portal database and logins'),
    ('Dashboard', 'Paystack', 'https://dashboard.paystack.com', 'Payments')
  ) as x(kind, label, url, note)
  where not exists (select 1 from public.project_resources r where r.project_id = v_project and r.url = x.url);

  -- Notes and decisions
  insert into public.project_updates (project_id, happened_on, kind, body)
  select v_project, x.happened_on::date, x.kind, x.body
  from (values
    ('2026-12-18', 'note', 'First version of the Elevate Portal created, starting from Nova.'),
    ('2026-12-19', 'decision', 'Finance confirmed Paystack as the payment provider.'),
    ('2026-12-19', 'decision', 'The portal gets its own repository with main and dev branches, instead of living inside Nova.'),
    ('2026-12-22', 'note', 'Portal live in the new TO ELEVATE Cloudflare account. Website moved from cPanel to Cloudflare.'),
    ('2026-12-23', 'decision', 'tele.org.za email runs on TOGI''s Microsoft 365 tenant.'),
    ('2026-12-23', 'decision', 'Resend is registered to admin@tele.org.za, not a personal address, so it belongs to TO ELEVATE.'),
    ('2026-12-23', 'note', 'Domain verified and healthy, email records in place, shared mailbox made. Waiting for Microsoft to open the mailbox so Resend can be confirmed.')
  ) as x(happened_on, kind, body)
  where not exists (select 1 from public.project_updates u where u.project_id = v_project and u.body = x.body);

  -- 4. How it's done (Workflow tab). Clients can read this tab.
  select coalesce(max(position), -1) + 1 into v_base from public.workflow_steps where project_id = v_project;
  insert into public.workflow_steps (project_id, position, title, owner, details)
  select v_project, v_base + x.pos, x.title, 'Nadeem', x.details
  from (values
    (0, 'Add a domain to Microsoft 365',
        E'1. Microsoft 365 admin centre: Settings, Domains, then Add domain (or Start setup if it says Incomplete).\n2. Choose to sign in to Cloudflare, using the account that holds the domain.\n3. Check the conflicting records. No website records should be on the list to be removed.\n4. Authorise, go back to Microsoft and refresh until the domain says Healthy.'),
    (1, 'Create a shared mailbox',
        E'1. Admin centre: Teams and groups, Shared mailboxes, then Add.\n2. Pick the right domain in the dropdown. It starts on the main one.\n3. Add yourself as a member.\n4. Wait for access to come through, then in Outlook on the web right-click Folders and choose Add shared folder or mailbox.'),
    (2, 'Put an app on a subdomain in Cloudflare',
        E'1. Open the worker in the right Cloudflare account.\n2. Go to Domains and Routes, then add a Domain.\n3. Pick the domain and type the subdomain in front.'),
    (3, 'Set up Resend for a domain',
        E'1. Sign up with the client''s own admin mailbox, not a personal one, and confirm the verification email.\n2. In Resend, add the domain and copy its records into Cloudflare.\n3. Leave the Microsoft MX record as it is.\n4. Once verified, connect the app and send a test email.')
  ) as x(pos, title, details)
  where not exists (
    select 1 from public.workflow_steps w where w.project_id = v_project and w.title = x.title
  );
end $$;

-- Shows what is in the project now
select p.name as project, c.name as client, p.progress as percent_done,
       count(*) filter (where i.status = 'done')    as done,
       count(*) filter (where i.status = 'waiting') as waiting,
       count(*) filter (where i.status = 'doing')   as in_progress,
       count(*) filter (where i.status = 'todo')    as to_do
from public.projects p
join public.clients c on c.id = p.client_id
join public.project_items i on i.project_id = p.id
where lower(btrim(p.name)) = 'to elevate portal'
group by p.id, p.name, c.name, p.progress;
