-- =====================================================================
-- 029 — Brand library: brand guides and designs, stored in SharePoint
--
-- One row per brand (your own companies and your clients). Each row points at a folder in SharePoint,
-- where the actual files live. Work Hub only keeps the list of brands; the Work Hub server
-- (worker/brand.ts) lists, uploads and downloads the files with Microsoft Graph.
--
--   client_id empty  = one of your own companies (e.g. Nanotechnology IT Solutions)
--   client_id filled = that client's brand; that client can see (not change) it in their portal
--
-- Safe to run: it only adds a new table, its rules and its activity-log trigger.
-- Paste it into the Supabase SQL Editor and press Run.
-- =====================================================================

create table public.brand_folders (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) between 1 and 120),
  client_id     uuid references public.clients (id) on delete cascade, -- empty = our own company
  drive_item_id text not null unique,                                  -- the SharePoint folder's id
  web_url       text,                                                  -- link to open it in SharePoint
  notes         text,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index brand_folders_client_idx on public.brand_folders (client_id);

alter table public.brand_folders enable row level security;

-- The team (admin + staff) sees and manages every brand.
create policy "brands: team reads"   on public.brand_folders for select to authenticated using ((select public.is_staff()));
create policy "brands: team creates" on public.brand_folders for insert to authenticated with check ((select public.is_staff()));
create policy "brands: team updates" on public.brand_folders for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "brands: team deletes" on public.brand_folders for delete to authenticated using ((select public.is_staff()));

-- A client sees only their own company's brand, never your own companies' or other clients'.
create policy "brands: client reads own" on public.brand_folders for select to authenticated
  using (client_id is not null and client_id = (select public.my_client_id()));

create trigger audit_brand_folders after insert or update or delete on public.brand_folders
  for each row execute function public.audit_row();
