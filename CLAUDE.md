# Notes for AI assistants (Claude, Codex) working on Work Hub

Owner: Nadeem. He is learning JavaScript/TypeScript — explain changes in plain language,
keep code readable, and add short comments where something isn't obvious.

## Stack
- Vite + React 19 + TypeScript (strict), react-router v7, Tailwind v4 (`src/index.css`)
- Supabase (database + auth) via `src/lib/supabase.ts` — browser uses the anon key only
- Cloudflare Workers hosting with static assets (`wrangler.jsonc`, `npm run build` → `dist`) plus a small Worker
  (`worker/index.ts`) for `/api/*`. No `_redirects` file. `npm run build` also type-checks `worker/`.

## Rules
- Work on the `dev` branch. `main` is live.
- Database changes = a NEW numbered file in `supabase/migrations/` (e.g. `003_projects.sql`).
  Never edit a migration that has already been run. Tell Nadeem to run the new file in the Supabase SQL Editor.
- Every new table gets Row Level Security in the same migration, matching the role table below, AND an explicit
  `grant select, insert, update, delete on public.<table> to authenticated;` (this Supabase project doesn't grant it by itself; 038 forgot, 039 fixed it).
- Never put the service_role key or any secret in the repo.
- Client-facing actions that change data (approve an extra, accept a quote) go through
  SECURITY DEFINER functions (see `respond_to_extra`, `respond_to_quote`), not open UPDATE policies.
- Look: Keystone layout in NAVY & GOLD (Nadeem's choice, 20 Dec 2026 — business-professional, matches the logo; the earlier
  plum/pink version was "too pink, too toy-like". Don't switch back to plum or pink, and don't add a light theme).
  Midnight-navy page with a soft blue glow and faint twinkling stars, glass cards (`card`, no backdrop blur so text stays sharp
  on Windows), ONE gold accent (no glows), amber count badges, sky blue as the second chart colour. Must look grown-up, never toy-like.
  Icons: Lucide only (`lucide-react`), thin strokes (1.75), never emojis or symbol characters (▶ ✓ ↗ ‹ ✕ etc.).
  Fonts are bundled (`@fontsource`, imported in `main.tsx`) — don't load them from Google.
  Font: Plus Jakarta Sans everywhere. Page titles (every `h1` inside `<main data-shell>`, automatic) and big numbers
  (`font-display`) are bold and tight — no serif (Nadeem, Dec 2026: the tall serif looked stretched). Admin menu (`AdminLayout.tsx`): slim and QUIET
  (Nadeem, 23 Dec 2026: the big glossy panel with pills and the white rail was too loud and left an empty dark block; don't bring it back).
  A small strip of icons, only as tall as its links, in the middle of the left edge (not at the top: it looked like it was hanging), that opens over the page on hover/focus; a pin keeps it open (`wh-menu-pinned`).
  On desktop the menu and top bar never move: only the page under the top bar scrolls, and the tabs on client/project pages stay in view (`<Tabs sticky>`).
  Flat rows, gold icon for the current page. Top links (Overview, My work, Calendar, Clients, Projects) then groups (Support, Business,
  Resources, Team, Study, Settings; add new pages to `GROUPS`, with an icon from `ICONS`), one open at a time. Amber badges =
  live counts (open tickets, my open tasks, events today), a dot while slim. ⌘K / Ctrl+K finds clients, projects and pages. Phone: a drawer.
  Top bar: Back button (Nadeem, Dec 2026: previous page, always in view; also in the phone header; client/project tabs use `replace` so Back leaves the page), breadcrumb, search, date/time, calendar, gold tasks button, bell, initials. Pages fade in (`page-in`); respect
  reduced motion. Charts: `AreaChart` (smooth gold line + soft fill), `ColumnChart` (one series = quiet navy
  bars with the latest in gold). Tabs (`Tabs.tsx`) are gold pills. Overview (admins): Today's champions + Team today (`TeamPulse.tsx`: per person open/late
  tickets, closed today / last 7 days, open tasks, projects via tasks.project_id with progress; flags "Carrying a lot" / "Free to help" / "On leave").
  Fair-reporting rules (Nadeem, Dec 2026 — no false live displays): a solved ticket counts for who CLOSED it (`tickets.resolved_by`,
  migration 030, trigger; falls back to assignee), champions = tickets closed + tasks done (today, else last 7 days), tickets and tasks
  are judged separately and only "clearly above" (≥4 and ≥1.6× average) is flagged, people on approved leave are left out of averages.
  Tasks can go to "Whole team" = one copy per person (no shared-task column).
  Champions card also lists "Champion each day" (last 7 days, `daily` from `useTeamPulse`). Team today scrolls by itself like a ticker
  when it's taller than the card (`src/components/AutoScroll.tsx`: pauses on hover/focus/hand scroll, pause button, off for reduced motion).
  Trend pills show real differences ("+2 vs last week"), never percentages of tiny numbers. Client portal = dark frosted header with pill tabs.
  One look only: no theme switch. Login (`Login.css`) and reset password use the same navy glow, stars, glass and gold;
  paper pages (quotes, invoices, reports) stay white with `print-page`.
  No glowing focus ring on inputs (the border turns gold instead). Use the shared classes in `src/index.css` (`card`, `input`, `label`, `btn-primary`, `btn-ghost`, `pill`,
  `th`, `td`) and the colour tokens there (`accent-text` for gold link text, `accent-hi` for the light top of gold buttons, `success`/`danger`/`warn`/`info` + `-soft`,
  `caution` for "due today", `on-solid` for text on a solid coloured button, `eyebrow` for the soft-gold date line).
  Every colour must be a token.
  Don't hard-code hex colours in pages.
- Run `npm run build` before committing; it must pass.

## Roles (source of truth: the Team & roles design + 001 migration)
| | Admin | Staff | Client |
|---|---|---|---|
| Tickets | all | all | own company, no internal notes |
| Clients, projects, CRM | all | all | own projects only |
| Finance (quotes/invoices) | all | none | own, once sent |
| Claims | approve/pay | submit own | none |
| HR (leave, time, docs) | all | own | none |
| Study reminders | own only | own only | none |
| Team & roles | yes | no | no |

Custom roles (migration 013): a staff member can have one `roles` row (`profiles.role_id`) that ADDS powers:
`finance` (Finance, Vendors, money reports, claims), `hr` (everyone's leave/time/HR docs), `websites` (manage sites,
uploads, auto-mark), `announcements`. Database: `public.can('finance')` (true for admins) in extra OR'ed policies.
App: `canDo(profile, perm)` / `useCan()` from AuthProvider, `RequireRole perm=…`, menu `perm`. Worker: `db.can()`.

## Layout
- `src/layouts/AdminLayout.tsx` — admin/staff menu (role-filtered)
- `src/layouts/ClientLayout.tsx` — client portal header
- `src/pages/admin/*`, `src/pages/client/*` — screens
- `src/auth/*` — session/profile and route guards
- Built: every designed screen. Admin/staff: Overview, Tickets, Ticket detail, Clients, Projects, CRM pipeline,
  Finance, Reports, Study, HR, Team. Client: Dashboard, Tickets, Projects, Quotes & invoices.
- File uploads: private Storage buckets `receipts`, `hr-docs`, `ticket-files` (migration 004); use `src/lib/files.ts`
  (`uploadFile`, `openFile` with 60-second signed links) — never make a bucket public.
- Emails: database triggers call Resend through pg_net (migration 005). Settings live in Supabase Vault
  (`resend_api_key`, `email_from`, `app_url`), read with `public.setting()`. Send with `public.send_email()`;
  every email is logged in `email_log`. Never email clients about internal notes.
- Vendors (admin only, migration 006): pg_cron runs `email_vendor_renewals()` daily at 06:00 UTC.
- CRM (migration 007): `contacts` (on a deal and/or client), `deal_activities` (call/email/meeting/note), `deals.source`.
  `convert_deal()` turns a deal into a client and, for admins, a draft quote. Team-only; clients see none of it.
- Internal work (migration 008, team-only): `tasks`, `kb_articles`, `announcements` (admins post), `notifications`.
  Notifications are only created by database triggers (`public.notify()`); the browser can read/mark/delete its own.
  Pages: My work, Tasks, Knowledge base, Announcements; bell = `src/components/NotificationBell.tsx`.
- Migration 009: `business_profile` (one row, edited on Team & settings, printed on PDFs; replaces the old
  constants), `clients.billing_details`, `tickets.resolved_at`, `client_month_report()` RPC (team: any client;
  client: own) + pg_cron monthly email on the 1st, `events` (calendar; private = creator only), `audit_log`
  (triggers on key tables, admin read-only, kept 1 year), `profiles.email_notifications` (notify() also emails
  task/event/announcement/leave/claim), emails in the navy/gold look.
- Printable pages (outside the layouts): `/print/doc/:id` (PrintDocument) and `/app/report` + `/portal/report`
  (MonthlyReport). "Download PDF" = `window.print()` → Save as PDF; `PrintBar` is hidden when printing.
- Calendar (`/app/calendar`) merges events, approved leave, task/project/invoice/renewal dates, CRM follow-ups,
  own study reminders and SA public holidays (`src/lib/holidays.ts`). Activity log (`/app/activity`, admin) has
  the JSON backup download and Clear logs (`admin_clear_logs()`, migration 012 — always leaves a "Logs cleared" entry).
- Website CMS (migration 010): `sites` (client website; kind github/cloudflare/wordpress/other; admin manages), `site_fields`
  (editable parts found by scanning `data-cms` markers), `site_changes` (edit = new value for a field; request = words +
  photos), private bucket `site-images`. Publishing happens ONLY in the Cloudflare Worker (`worker/`): it calls Supabase
  with the user's own JWT (RLS applies), checks permission before touching GitHub, commits pages + photos in one
  commit, then calls `cms_mark_published()`. GitHub token = Cloudflare secret `GITHUB_TOKEN`. Rich text is sanitised
  on publish (`worker/html.ts`) and before display (`src/lib/richtext.ts`) — never render site HTML without it.
  Pages: admin `/app/websites`, client `/portal/website`. `wrangler.jsonc` runs the worker first only for `/api/*`.
- Cloudflare Pages direct-upload sites (migration 011, kind `cloudflare`): Work Hub's copy = bucket `site-files`
  + `site_files` (hash = Cloudflare's blake3 fingerprint, deployed_hash = live). Live page = uploaded copy + field values
  that differ from `site_fields.base_value` (`buildLivePage`). Deploys use the Pages direct-upload API (`worker/pages.ts`);
  secret `CLOUDFLARE_API_TOKEN`. Drift check: latest production deployment must equal `sites.cf_deployment_id`, else
  publishing stops (someone uploaded in the dashboard). Browser upload = `src/lib/siteUpload.ts` (zip via fflate);
  re-uploads merge (scan mode 'merge') and re-run auto-mark on pages that had fields. `cfHash` exists in both
  `worker/pages.ts` and `src/lib/siteUpload.ts` — keep them identical.
- People (Team & settings): invite / block / send login link go through the Worker (`worker/users.ts`, `/api/users/*`)
  using the Cloudflare secret `SUPABASE_SERVICE_ROLE_KEY` — only after checking the caller is an admin with their own
  JWT. The browser never gets that key. "Remove access" = ban (history kept), not delete. Blocked people (`profiles.access_blocked_until`,
  migration 020) show under "Removed people" on the Team page and are left out of "assign to" lists.
  "Delete permanently" (Removed people only, admin types DELETE): `/api/users/delete` removes their files in
  receipts/hr-docs/study-files `<id>/`, then `admin_delete_person()` (migration 028) deletes the login (cascades
  their own records; shared work is unlinked via `on delete set null`) and clears them from audit_log and email_log.
  Nadeem asked for this on purpose — it is the ONLY place a person is hard-deleted.
- Website leads (migration 014): `lead_sources` (domains + public form_key, admin-managed in CRM pipeline → Website forms,
  `src/components/LeadForms.tsx`), `deals.lead_source_id`. Public endpoint `/api/leads?key=` (`worker/leads.ts`, no login):
  checks Origin against the key's domains (CORS only for those), honeypot field `website`, then calls `intake_lead()`
  with the service_role key (function granted to service_role only). Dedup by email within 1 hour; 30 per 10 min.
- Logins vault (migration 016, `/app/logins`): `credentials` holds only label/client/kind/url + `secret_id`; username,
  password and notes are one JSON secret in Supabase Vault. Never select from `vault.*` in the app — use the RPCs
  `credential_save`, `credential_reveal` (logs to `credential_views`), `credential_delete` (admin). Passwords are admin-only;
  an admin unlocks a staff member until a set time with `vault_grant` (UI: until 23:59 today) and locks with `vault_revoke`.
  `has_vault_access()` / `my_vault_until()` decide. Clients never see the vault.
- Workflow & training (migration 016): `workflow_steps` + `training_sessions` per project, shown by
  `src/components/ProjectWorkflow.tsx` (editable in the admin project editor, read-only on client My projects).
  Clients confirm training with `confirm_training()`.
- Client page (`/app/clients/:id`, `ClientPage.tsx`): everything about one client in one place (Nadeem, Dec 2026): projects, support
  and tasks, people, websites and logins (same `LoginRow` as the vault, so views are still logged), deals, quotes/invoices, vendors, reports.
- Project page (`/app/projects/:id`, `ProjectPage.tsx`, migration 035): overview (waiting on whom, next up, key facts, links, updates),
  checklist, work done, how it's done, resources, updates, tasks and tickets, details. The tab is in the address (`?tab=`).
  Tables: `project_items` (status todo/doing/waiting/done, `waiting_on`, done_on, client_visible; a trigger sets
  `projects.progress` = done / all), `project_resources` (links only, never passwords), `project_updates` (notes/decisions),
  `projects.summary` (client can read it). Clients read only client_visible items; the portal shows the done ones as "Work done so far".
  "Add work" button (`LogWork.tsx`): one thing per line, status, date, area, and tick off open items, in one save. New done work is
  shown to the client unless unticked; open work never is.
  Files: private bucket `project-files`, path `<project id>/<file>` (migration 036, `ProjectFiles.tsx`, team only, 25 MB).
  Data helpers in `src/lib/projects.ts`. One-off starter lists live in `supabase/seeds/`.
  Nadeem's rule: ALL TO ELEVATE work, checks and blockers go into its project here, with the date it was done.
- Deleting a project (migration 041, Nadeem Dec 2026: "it gets deleted, but it can be restored, and I make the final call"): `bin_project()` (team) sets
  `projects.deleted_at`; a restrictive policy hides it everywhere. Admins see `DeletedProjects.tsx` on the Projects page: `restore_project()` or
  `purge_project()` (type the name). Direct deletes are refused. Records that only point at a project (tickets, tasks, invoices) stay visible via
  `can_see_project()`: if 034 is ever re-run, run 041 again after it. SECURITY DEFINER code that lists projects must read `live_projects`.
- Project report (`/app/project-report/:id`, `src/pages/ProjectReport.tsx`, "Export report" on the project page, team only): progress, flow diagram
  (one box per checklist area, in order), work done, checklist, how it's done, decisions, links. Tick parts off to leave them out; "For the client"
  keeps only `client_visible` items and drops decisions and links. Several pages long, so it prints with the named `@page report` margins.
- Work-done report (migration 016): `client_work_report(client, from, to)` → `src/pages/WorkReport.tsx` at
  `/app/work-report` and `/portal/work-report` (remote sessions, tickets, training, projects; internal tasks team-only).
- Study library (migration 022, `/app/study/library`, owner only like study reminders): `study_courses` → `study_units`
  (`opens_on`) → `study_topics` (notes, done). Files in private bucket `study-files`, path `<user id>/<topic id>/<file>`,
  component `src/components/StudyFiles.tsx`. `src/lib/studyTemplate.ts` = one-click IQ Academy certificate outline.
  Study reminder goals are free text (datalist suggests used goals + library courses).
- Not built yet: study reminder emails, direct WordPress publishing (WordPress sites use requests).
- Leave (migration 023): types per SA law (BCEA) — annual, sick (3-year cycle from `started_on`), family responsibility,
  maternity, parental, unpaid. Allowances in `LEAVE_POLICY` (`src/lib/business.ts`); day counting and balances in
  `src/lib/leave.ts` (skips SA public holidays). Balances show in `LeaveBalanceCard` (HR) and `MyLeaveCard`
  (Overview, everyone: all balances at once + links). Leave rules page (`/app/leave-rules`, `src/pages/admin/LeaveRules.tsx`, menu
  HR → Leave rules): plain-English BCEA guide (annual, sick, family responsibility, maternity/parental per the ConCourt
  Van Wyk judgment of 3 Oct 2025, unpaid, public holidays), legal minimums, paid vs unpaid. Update its RULES list if the law changes.
  Managers (admin or can('hr')) also get a "For managers" tab (DUTIES list: employer obligations) and, on Overview,
  `WhosAwayCard` (approved leave today + next 7 days, requests waiting to approve).
  Maternity + parental leave = ONE shared pool of 130 calendar days (4 months + 10 days) per birth (Van Wyk, Oct 2025):
  `leaveBalances` shows a single "Parental leave (incl. maternity)" line counting both types.
- Grievances (migration 029, `/app/grievances`, `src/pages/admin/Grievances.tsx`, menu HR → Grievances, team only):
  `grievances` (GRV-0001 via identity `ref`; category, subject, details, optional `file_path` in `hr-docs/<user id>/grievances/`,
  `wants_meeting`, `level` 1 line manager → 2 senior manager → 3 HR/director, status open/in_discussion/resolved/withdrawn) +
  `grievance_updates` (timeline: response/reply/escalated/resolved/withdrawn, who, level). RLS: employee reads own; admins +
  `can('hr')` read all; employee may only INSERT their own at level 1/open; no UPDATE/DELETE policies. Changes only via SECURITY
  DEFINER `grievance_reply`, `grievance_escalate`, `grievance_withdraw` (employee, own) and `grievance_respond(id, text,
  'discuss'|'resolve'|'escalate')` (handlers). Bell only (kind 'grievance', no email, no audit trigger): new/escalated/replies →
  admins + HR people (`notify_grievance_handlers`, subject only); responses/outcomes → the employee. "Tools & equipment I need"
  shows a link to raise a purchase requisition on Requests first. Confidential — never surface grievances anywhere else.
- Quote deposits (migration 031): `documents.deposit_percent` (0/25/50/100; new quotes default 50 — Nadeem's rule: no work before
  50% is paid). Set in the Finance editor (saved right after `save_document`), shown on the preview and the printed quote with
  "Work starts only once the deposit of R… has been paid", balance due on completion, EFT reference + bank details. Invoices: always 0.
- Claims: everyone on the team (admins and HR managers too) submits their own on HR → My claims (filtered to `user_id`).
  Finance → Claims approves/pays back; "Add to invoice" calls `bill_claim_to_invoice()` (migration 024), which adds the claim
  to the client's newest draft invoice (or a new one) and sets `claims.billed_invoice_id` so it can't be billed twice.
- Freshdesk two-way sync (migration 025, `worker/freshdesk.ts`): `tickets.external_source='freshdesk'` + `external_id/url/status`,
  `ticket_messages.external_id` ('fd:<conversation id>', unique) + `external_author`, `clients.freshdesk_company_id`.
  In: Freshdesk automation → `POST /api/freshdesk/webhook?secret=` with `{"ticket_id":"{{ticket.id}}"}`; the Worker refetches the
  ticket and calls `freshdesk_save_tickets()` (service_role only). Admin "Sync from Freshdesk" on Tickets = `/api/freshdesk/sync`
  in batches of 25. Out: team replies/notes → `/api/freshdesk/reply`, status/priority/assignee → `/api/freshdesk/update`
  (Freshdesk first, then Work Hub; people must be Freshdesk agents with the same email). Freshdesk is the master copy;
  status only follows Freshdesk when Freshdesk's own status code changed. No Work Hub emails, deadlines or bell notifications
  for Freshdesk tickets (trigger WHEN clauses); clients can't reply to them in the portal (they reply to the email).
  Secrets: FRESHDESK_DOMAIN, FRESHDESK_API_KEY, FRESHDESK_WEBHOOK_SECRET.
  Optional FRESHDESK_ONLY (Nadeem, Dec 2026: "Technical Department"): only tickets in that Freshdesk group or mailbox are
  copied (webhook + sync skip the rest); comma list of group names, mailbox names/emails or ids; an unknown name stops with a
  message listing Freshdesk's groups. Admin "Check groups" on the Tickets Freshdesk card = `/api/freshdesk/channels`.
  Client support at a glance: `src/components/ClientSupport.tsx` on the Clients page (open by who's handling, closed this
  week/month by who closed). Reports → Tickets has Source (Freshdesk / Work Hub) and Client filters + per-person tables.
- Campuses (migration 032): `campuses` (client_id, name, sort; unique name per client) for clients with several sites
  (The Leadership College: two main campuses + a junior campus). `tickets.campus_id` / `projects.campus_id` (optional,
  on delete set null; trigger `campus_matches_client` keeps it on the same client, clears it if the client changes).
  RLS: team reads, admins add/edit/remove, clients read own. Managed in `src/components/ClientCampuses.tsx` (Clients page);
  pickers show only when the client has campuses (`useCampuses` in `src/lib/campuses.ts`). Joins use `withCampus()`, which
  retries without `campus:campuses(name)` if the migration isn't run yet.
- Campus view (migration 038, Nadeem Dec 2026: "it stays one client, but when I go into the campus it must give me everything"): the client page has a campus bar
  (only when the client has campuses) that narrows EVERY tab to one campus (`?campus=<id>`, `narrow()` in `ClientPage.tsx`; `none` = not linked yet, with pickers).
  `campus_id` also on contacts, credentials (via `credential_set_campus()`), sites, vendors, tasks; tasks and checklist items follow their project.
  `client_assets` = infrastructure (area, quantity, model, location, provider + contact, account number, contract end, status; never passwords),
  `client_plans` = 5-year plan (year, area, status, rough cost). Team-only. Components `ClientAssets`, `ClientPlan`, `CampusTag`; helpers in `src/lib/campuses.ts`.
  Places have the client's own word (`clients.site_word`, migration 040: campus/school/shop/branch/office/site; `src/lib/siteWord.ts`, never write "campus" in new
  screen text). Added right on the client page (`AddPlace`), managed on Details. Overview starts with `ClientPulse`: figures, tickets per month, plan progress. New client-level things should get `campus_id` too and be added to `narrow()`.
- Campus logins (migration 033): `profiles.campus_id` (client logins; admin sets it on Team & settings under the company;
  empty = whole company). `my_campus_id()`; "tickets: client reads own" also requires the login's campus when set (replies
  follow via the tickets rule); trigger `tickets_a_campus_from_login` tags tickets raised by a campus login; only admins change
  campus (`protect_profile_fields`). Portal My tickets shows "For <campus>" or a campus picker for whole-company logins.
  AuthProvider/Team load `campus_id` with a fallback if 033 isn't run. Use: one secretary login per campus raises requests.
- View as (Team & settings → "View as", admins only): see Work Hub exactly as another person does, read-only.
  Worker `/api/users/preview` → `UserAdmin.previewLogin()`: generate_link (magiclink, no email) + /auth/v1/verify on the server;
  only the access token (~1 h) goes to the browser. Only for people who have logged in before (else it would accept their invite).
  `src/lib/preview.ts` keeps it in sessionStorage (this tab), makes a second Supabase client whose fetch blocks every write
  (only GET/HEAD, read-only RPCs in READ_ONLY_RPCS, storage sign). `src/lib/supabase.ts` exports `supabase` as a Proxy to the
  active client (`auth` is always the admin's own = `baseSupabase`); `serverApi` refuses calls during a preview except
  cms/status. AuthProvider loads the previewed person's profile; `PreviewBar` (bottom) shows who + Exit preview; auto-ends at expiry.
  Side effect: the person's "last login" updates when previewed. Add any new read-only RPC used by pages to READ_ONLY_RPCS.
- Private clients (migration 034, Nadeem Dec 2026): `clients.is_private` = "Private (only me)" tickbox on the client (admin only;
  trigger `protect_client_private`). `can_see_client(id)` = admin, that client's own logins, or not private. RESTRICTIVE policy
  "private clients: hide" on clients and on every public table with client_id; "…hide project"/"…hide ticket" on tables with
  project_id/ticket_id (via exists on projects/tickets). A DO loop in 034 adds them from information_schema — re-run 034 after
  adding a table with client_id/project_id/ticket_id. Use: his own clients (MBM) private; group entities (TOGI, TLC…) shared.
- Import work (project page, `ImportWork.tsx` + `src/lib/projectImport.ts`): fills a project from a `workhub-project` .json file (items, links,
  updates, steps); skips what is there, can move same-title items over from the client's other projects. Nadeem (Dec 2026) wants things done in
  the app, not in Supabase: give him a project file, not SQL, for project history. Example: `supabase/seeds/to_elevate_website.json`.
- Archive client (migration 037, admin only): `clients.archived_at`. Off the Clients list ("Show archived") and their projects off the Projects page;
  pickers use `listClients()` (`src/lib/clients.ts`), which puts archived clients last, marked. Remove on each row and on Details = `RemoveClient`.
- Delete client (Clients page, admin only, type the name): cascades tickets, projects, campuses, contacts; blocked by quotes/
  invoices (`documents` on delete restrict) on purpose.
- Group entities (Dec 2026): Two Oceans Education Foundation (parent) and its entities are internal, unbilled clients
  (plan 'Internal (not billed)'): The Leadership College, TLC Academy, TLC Chiefs Academy, Two Oceans Leadership Institute,
  Two Oceans Graduate Institute (TOGI), To Elevate, HIFTH. No parent link in the database yet (only a note).
- `src/components/Rotator.tsx`: one slide at a time, turns every 6 s, pauses on hover/focus, holds 20 s after a manual
  move, pause button, no auto-turn with reduced motion. Used by the leave card and Overview's "Open pipeline by stage"
  (overview + one slide per stage with deal owner). Tickets stay a fixed list on purpose — don't rotate urgent work.
- Charts: `src/components/charts/ColumnChart.tsx` (1–2 series columns, hover + table view) and `BarList.tsx` (horizontal bars). Series colours `chart-1` (gold) / `chart-2` (sky blue) / `chart-quiet` (navy) in `src/index.css`, checked with the dataviz validator. Used on Overview, client Dashboard and Reports.
- Shared helpers: `src/lib/team.ts` (`useTeam`), `src/components/Tabs.tsx`, `src/components/PhaseSteps.tsx`, `src/lib/finance.ts`, `src/lib/business.ts` (`useBusiness`), `src/lib/files.ts`, `src/components/TicketFiles.tsx`, `src/components/EmailSettings.tsx`.
- Requests page (`/app/requests`, migration 026, `src/pages/admin/Requests.tsx`, team only):
  • Purchase requisitions: `requisitions` (REQ-0001 via trigger, status waiting → approved/declined → ordered → received, or
    cancelled by the requester while waiting) + `requisition_lines` (estimated prices incl. VAT) + view `requisition_totals`.
    Sent with `submit_requisition()` (header + lines in one go). Quote file in the `receipts` bucket under the requester's folder.
    Staff see their own; admins + `can('finance')` see and decide all. `decided_by/at` stamped by trigger. Notifications kind 'requisition'.
  • Internal help requests: `tasks` rows with `kind = 'request'` + `category` + `response`, so they also show in Tasks / My work.
    No assignee → admins are notified (`notify_on_request`); the asker hears when it's answered or done.
- Course design (`/app/course-design`, team only, menu Resources; Nadeem, Dec 2026: design the course here first, then build it in Moodle, and never
  show a design Moodle can't do). Tabs: Designs, Moodle playbook, Versions and plugins. No tables of its own.
  Designs in `src/lib/courseDesigns.ts` (Academic module = university, Weekly rhythm = short courses, Occupational path = QCTO), standard Moodle only
  (Boost + standard formats, no plugins), each with `checkedOn` versions: the page hides a design on a version it wasn't checked on.
  "Use this design" makes a project (type "Course design") with the full checklist, a preview link and a decision note (`startCourseProject`).
  `lookCode()` = SCSS for Boost's Raw SCSS box, limited to one course category so clients sharing a Moodle site keep their own look.
  Drawing: `src/components/CoursePreview.tsx` (hex colours allowed there too, like DesignPreviews); full size at `/app/course-preview/:key`.
  Playbook pages and the plugin list: `src/lib/moodlePlaybook.ts` (checked against the Moodle 5.2 source), drawings in `PlaybookSketch.tsx`.
- Tools (`/app/tools`, team only, `src/pages/admin/Tools.tsx`): a list of small utilities; add a tool = page under
  `src/pages/admin/tools/` + route in App.tsx + one entry in `TOOLS`. First tool: IVR voice prompts
  (`/app/tools/ivr-prompts`, `src/lib/tts.ts`) — Piper text-to-speech in the browser (onnxruntime-web + piper_phonemize from
  jsDelivr, voice models from Hugging Face `rhasspy/piper-voices` v1.0.0, kept in the Cache API), resampled to 8/16 kHz mono
  WAV (16-bit PCM, A-law or µ-law). No database, no secrets; prompts live in localStorage only.
  Second tool: Network config (`/app/tools/network-config`, `src/lib/mikrotik.ts`) — builds a RouterOS 7 `.rsc` for a
  MikroTik site: VLAN-aware bridge, VLAN interfaces + IP + DHCP, trunk/access ports, firewall (input: only MGMT list manages
  the router; forward: internet per VLAN, inter-VLAN blocked unless ticked, Management reaches all), NAT, SIP ALG off,
  services locked to the Management subnet, vlan-filtering switched on last. Site kept in localStorage (PPPoE password never
  saved). No database, no secrets. UniFi and Ruijie (Reyee) still to come — they're set up through their controllers.
  Third tool: Design styles (`/app/tools/design-styles`) — Nadeem's library of looks for future apps and sites (wow styles
  only — he cut the plain ones: Navy glass (current), Keystone plum, Sticky scroll story (pinned section, icons fly in and stay — the TO ELEVATE
  website effect; its preview is a real mini page you can scroll), Liquid glass, Midnight beam, Aurora, Bento grid, Dark luxury). Data in
  `src/lib/designStyles.ts` (name, palette, fonts, shapes, motion, a copy-paste design brief); live previews in
  `src/components/DesignPreviews.tsx` (the ONE place hex colours are allowed — they're each style's own colours) with
  animations in `src/index.css` (`ds-` classes, only while the preview's play button is on). Add a style = one entry in
  each file. When Nadeem asks for a new design, offer the styles from this library first.
