-- =====================================================================
-- Work Hub — step 29: Project library
-- Paste into Supabase → SQL Editor → New query → Run (after 028).
-- Safe to run once: it only ADDS a table, a private bucket and policies.
--
-- One card for every app, site or tool Nadeem has built:
--   screenshot, short summary, longer write-up, the stack it uses,
--   what can be reused next time (so we stop rebuilding the same things),
--   and links to the live site and the GitHub repo.
--
-- Who sees what:
--   admin  → add, edit, delete cards and screenshots
--   staff  → read only (so they know what we can offer clients)
--   client → nothing
--
-- Staff ask for a product with the "Request this software" button. That
-- simply creates an internal request (tasks.kind = 'request', step 26),
-- so admins get the usual bell notification. No new table needed for it.
--
-- Screenshots go in a new PRIVATE bucket `project-previews`
-- (images only, up to 5 MB). Path: <project id>/<file>
-- =====================================================================

create table public.library_projects (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  kind            text not null default 'App'
                    check (kind in ('App', 'Website', 'Portal', 'Tool')),
  status          text not null default 'Building'
                    check (status in ('Idea', 'Building', 'Demo', 'Live', 'Paused')),
  summary         text not null default '',      -- one line shown on the card
  write_up        text not null default '',      -- the longer story: what it does, who it's for
  stack           text[] not null default '{}',  -- e.g. {React, Supabase, Cloudflare Workers}
  reusable        text not null default '',      -- parts to copy into the next build
  live_url        text check (live_url is null or live_url ~* '^https?://'),  -- only real web links
  repo            text,                          -- e.g. Nado-ops/workhub
  screenshot_path text,                          -- file in the project-previews bucket
  sort_order      int  not null default 0,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger library_projects_touch before update on public.library_projects
  for each row execute function public.touch_updated_at();


-- ---------- Row Level Security ----------
alter table public.library_projects enable row level security;

create policy "library: team reads" on public.library_projects for select to authenticated
  using (public.is_staff());          -- is_staff() = admin AND staff

create policy "library: admin manages" on public.library_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());


-- ---------- Storage: private bucket for screenshots ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-previews', 'project-previews', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "project-previews: team reads" on storage.objects for select to authenticated
  using (bucket_id = 'project-previews' and public.is_staff());

create policy "project-previews: admin uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-previews' and public.is_admin());

create policy "project-previews: admin changes" on storage.objects for update to authenticated
  using (bucket_id = 'project-previews' and public.is_admin())
  with check (bucket_id = 'project-previews' and public.is_admin());

create policy "project-previews: admin deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'project-previews' and public.is_admin());


-- ---------- Starter cards ----------
-- A first draft for each project, so the page isn't empty. Edit them in
-- Work Hub as you review each app (add the screenshot there too).
insert into public.library_projects (name, kind, status, summary, write_up, stack, reusable, live_url, repo, sort_order) values
(
  'Work Hub', 'App', 'Live',
  'Our all-in-one work app: CRM, tickets, projects, finance, HR, study and tools.',
  'Runs the business day to day. Admin, staff and client logins, each seeing only what they should. '
  || 'CRM pipeline with website lead forms, support tickets (with Freshdesk sync), projects with workflow and training, '
  || 'quotes, invoices and claims, HR with South African leave rules, a logins vault, a website CMS, reports and a Tools section.',
  array['React', 'TypeScript', 'Tailwind', 'Supabase', 'Cloudflare Workers', 'Resend'],
  'Role-based login with custom roles · Row Level Security patterns · Quotes and invoices with VAT · SA leave rules and balance card · '
  || 'Rotating cards · Private file uploads with short links · Email notifications · Website lead forms · Website CMS',
  'https://workhub.nadeemariefdien374.workers.dev', 'Nado-ops/workhub', 10
),
(
  'Nova (nano-campus-hub)', 'App', 'Live',
  'Student information system for colleges, universities, schools and QCTO providers.',
  'Applications to admissions, student portal (marks, journey, transcripts, finance), and role dashboards '
  || 'for advisors, admin, HODs, ICT, operations, quality and directors. Transcript workflow from request to registrar sign-off.',
  array['React', 'Supabase', 'Cloudflare'],
  'Admin picks which modules each user can open · Application → admissions flow · Student portal · Transcript workflow · Base for client demos (one branch + one database per client)',
  null, null, 20
),
(
  'Elevate Portal', 'Portal', 'Demo',
  'Participant management portal for TO ELEVATE, built from a branch of Nova.',
  'Tracks participant history (completed, passed, failed, returning), amounts owed, payments and employers. '
  || 'Planned: company memberships with discounts, Paystack payments, badges and certificates, participant and company portals.',
  array['React', 'Supabase', 'Cloudflare Workers'],
  'Shows how to cut Nova down into a smaller portal for one client',
  'https://elevateportal.nadeemariefdien374.workers.dev', null, 30
),
(
  'MBM Dine', 'App', 'Demo',
  'Restaurant app: table bookings, delivery, collection and order-at-the-table.',
  'Built for MBM Heart & Harvest and kept as a demo branch to sell to other restaurants. '
  || 'Booking opens as a pop-up on the restaurant''s own site; pre-booked slots are blocked; owner, manager and staff logins.',
  array['React', 'Supabase', 'Cloudflare'],
  'Booking pop-up that works on mobile · Blocking already-booked slots · Owner / manager / staff roles',
  null, 'mbm_dine', 40
),
(
  'MBM Heart & Harvest website', 'Website', 'Live',
  'Restaurant website with store enquiries, events and a back-office portal.',
  'Static site on Cloudflare. Portal tabs for bookings, enquiries, tables and blogs. Online payments are the next phase.',
  array['HTML', 'CSS', 'JavaScript', 'Cloudflare'],
  'Back-office portal tabs · Enquiry store ("add to inquiry")',
  null, null, 50
),
(
  'TO ELEVATE website', 'Website', 'Building',
  'Website for TO ELEVATE''s professional learning programmes.',
  'Programme pages such as SLP 03, shown to the client on a Cloudflare preview for approval.',
  array['HTML', 'CSS', 'JavaScript', 'Cloudflare'],
  'Programme page layout',
  null, null, 60
),
(
  'IVR voice prompts', 'Tool', 'Live',
  'Turns typed phone-menu messages into phone-ready WAV files for a PABX.',
  'Lives in Work Hub → Tools. Text-to-speech runs in the browser, then the sound is converted to 8 or 16 kHz WAV.',
  array['TypeScript', 'Piper TTS', 'Web Audio'],
  'In-browser text-to-speech · WAV converter',
  null, 'Nado-ops/workhub', 70
),
(
  'Network config (MikroTik)', 'Tool', 'Building',
  'Builds one script that sets up a MikroTik router: VLANs, DHCP and firewall.',
  'Lives in Work Hub → Tools. UniFi and Ruijie (Reyee) still to come.',
  array['TypeScript', 'RouterOS 7'],
  'Site form → config script pattern (reuse for UniFi and Ruijie)',
  null, 'Nado-ops/workhub', 80
);
