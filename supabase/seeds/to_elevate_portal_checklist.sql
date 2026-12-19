-- One-off starter list: the TO ELEVATE Portal project and its checklist.
--
-- Run this AFTER 029_project_checklist.sql, once, in the Supabase SQL Editor.
-- It creates an internal project called "TO ELEVATE Portal" (if it isn't there yet)
-- and adds the items below. Running it again does not add duplicates.
-- Afterwards, tick items off in Work Hub → Projects → TO ELEVATE Portal.

do $$
declare
  v_project uuid;
begin
  select id into v_project from public.projects where name = 'TO ELEVATE Portal' limit 1;

  if v_project is null then
    insert into public.projects (client_id, name, type, phase, status)
    values (null, 'TO ELEVATE Portal', 'Nova SIS', 'build', 'active')
    returning id into v_project;
  end if;

  insert into public.project_items (project_id, position, area, title, status, link, notes)
  select v_project, x.pos, x.area, x.title, x.status, x.link, x.notes
  from (values
    -- Done and live
    (1,  'Look and feel', 'TO ELEVATE navy and gold colours',                 'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/36', null),
    (2,  'Look and feel', 'Fix Cloudflare build (Poppins font)',              'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/41', null),
    (3,  'Certificates',  'Certificates and badges issued automatically',     'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/37', null),
    (4,  'Certificates',  'Facilitator and manager signatures',               'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/39', null),
    (5,  'Payments',      'Paystack payment links and webhook',               'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/38', null),
    (6,  'Dashboard',     'New dashboard: outcomes chart, who owes, latest payments', 'done', 'https://github.com/Nado-ops/nano-campus-hub/pull/40', null),
    (7,  'Sign-ups',      'Webinar sign-up links that pick the webinar',      'done',    'https://github.com/Nado-ops/nano-campus-hub/pull/42', null),
    -- Built, waiting to be merged
    (8,  'Payments',      'Pay link in the approval email',                   'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/43', 'Merge, then run elevate-update.sql'),
    (9,  'Sign-ups',      'Apply page colours and TOGI logo',                 'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/43', 'Same PR as the pay link'),
    (10, 'Sign-ups',      'Sign-up form editor for admins',                   'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/44', 'Merge after #43'),
    (11, 'Marketing',     'Marketing library',                                'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/45', 'Merge after #44'),
    -- Still to do
    (12, 'Payments',      'Get Paystack keys from finance and add them in Cloudflare', 'todo', null, 'PAYSTACK_SECRET_KEY + SUPABASE_SERVICE_ROLE_KEY as secrets; webhook /api/paystack/webhook'),
    (13, 'Set-up',        'Unlink Lovable from the repo',                     'todo',    null, 'GitHub → Settings → Applications'),
    (14, 'Emails',        'Add each webinar''s joining link',                 'todo',    null, null),
    (15, 'Emails',        'Turn on email sending (Resend key) on the Emails page', 'todo', null, null),
    (16, 'Certificates',  'Certificate designer (layouts, colours, own background, signature pictures)', 'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/46', 'Merge after #45'),
    (17, 'Website',       'SLP 03: Grant''s photo and bio',                   'waiting', null, 'Waiting on Mel'),
    (18, 'Website',       'SLP 04 details for the website card',              'waiting', null, 'Waiting on Mel'),
    (19, 'Website',       'Point the website Register buttons at the portal sign-up links', 'todo', null, null),
    (20, 'Later',         'Participant portal (learners log in)',             'todo',    null, null),
    (21, 'Later',         'School / company group registration',              'todo',    null, null),
    (22, 'Demo',          'Demo the portal to Mel',                           'todo',    null, null),
    (23, 'Certificates',  'Signature lines level + tidier designer page',      'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/47', null),
    (24, 'Help desk',     'Help desk: Get help form, tickets, email replies, role-based access', 'waiting', 'https://github.com/Nado-ops/nano-campus-hub/pull/48', 'Merge, then run elevate-update.sql'),
    (25, 'Set-up',        'Users & Roles: deploy the Supabase functions',      'todo',    'https://github.com/Nado-ops/nano-campus-hub/pull/49', 'Add SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF secrets, then Run workflow'),
    (26, 'Help desk',     'Link the website to the Get help page',             'todo',    null, null)
  ) as x(pos, area, title, status, link, notes)
  where not exists (
    select 1 from public.project_items i where i.project_id = v_project and i.title = x.title
  );
end $$;
