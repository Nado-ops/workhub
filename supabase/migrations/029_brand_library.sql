-- =====================================================================
-- 029 — Brand library: brand guides and designs, stored in SharePoint
--
-- One row per brand (your own companies and your clients). Each row points at a folder in SharePoint,
-- where the actual files live. Work Hub only keeps the list of brands; the Work Hub server
-- (worker/brand.ts) lists, uploads and downloads the files with Microsoft Graph.
--
--   client_id empty  = one of your own companies (e.g. Nanotechnology IT Solutions)
--   client_id filled = that client's brand (just for sorting; clients never see the library)
--
-- Who sees what: admins see and manage every brand. Staff see a brand only when an admin has
-- switched on "Share with team" for it (team_access). Clients see nothing here.
--
-- Safe to run: it only adds a new table, its rules and its activity-log trigger.
-- Paste it into the Supabase SQL Editor and press Run.
-- =====================================================================

create table public.brand_folders (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) between 1 and 120),
  client_id     uuid references public.clients (id) on delete cascade, -- empty = our own company
  team_access   boolean not null default false,                       -- true = staff can see it too
  drive_item_id text not null unique,                                  -- the SharePoint folder's id
  web_url       text,                                                  -- link to open it in SharePoint
  notes         text,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index brand_folders_client_idx on public.brand_folders (client_id);

alter table public.brand_folders enable row level security;

-- Admins see and manage every brand.
create policy "brands: admin manages" on public.brand_folders for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Staff see only the brands an admin has shared with the team. Clients have no policy, so they see nothing.
create policy "brands: staff read shared" on public.brand_folders for select to authenticated
  using (team_access and (select public.is_staff()));

create trigger audit_brand_folders after insert or update or delete on public.brand_folders
  for each row execute function public.audit_row();
