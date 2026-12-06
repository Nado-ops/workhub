-- Team-only regulatory requirements and contacts. Keep historical entries by archiving.
create table public.regulatory_contacts (
  id uuid primary key default gen_random_uuid(),
  authority text not null check (btrim(authority) <> ''),
  full_name text,
  job_title text,
  email text,
  phone text,
  website text,
  notes text,
  archived boolean not null default false,
  updated_at timestamptz not null default now()
);
create table public.regulatory_requirements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  category text not null default 'General',
  description text,
  source_url text,
  evidence_url text,
  contact_id uuid references public.regulatory_contacts(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  owner_id uuid references public.profiles(id) on delete set null,
  due_on date,
  review_on date,
  status text not null default 'pending' check (status in ('pending','in_progress','verified','not_applicable','archived')),
  updated_at timestamptz not null default now(),
  constraint compliance_one_scope check (client_id is null or project_id is null)
);
create index regulatory_requirements_due on public.regulatory_requirements(due_on);
create index regulatory_requirements_review on public.regulatory_requirements(review_on);
create index regulatory_requirements_client on public.regulatory_requirements(client_id);
create index regulatory_requirements_project on public.regulatory_requirements(project_id);
create index regulatory_requirements_contact on public.regulatory_requirements(contact_id);
create index regulatory_requirements_owner on public.regulatory_requirements(owner_id);

alter table public.regulatory_contacts enable row level security;
alter table public.regulatory_requirements enable row level security;
revoke all on public.regulatory_contacts, public.regulatory_requirements from public, anon, authenticated;
grant select, insert, update on public.regulatory_contacts, public.regulatory_requirements to authenticated;
create policy "regulatory contacts: team reads" on public.regulatory_contacts for select to authenticated using ((select public.is_staff()));
create policy "regulatory contacts: team creates" on public.regulatory_contacts for insert to authenticated with check ((select public.is_staff()));
create policy "regulatory contacts: team updates" on public.regulatory_contacts for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "requirements: team reads" on public.regulatory_requirements for select to authenticated using ((select public.is_staff()));
create policy "requirements: team creates" on public.regulatory_requirements for insert to authenticated with check ((select public.is_staff()));
create policy "requirements: team updates" on public.regulatory_requirements for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create trigger regulatory_contacts_touch before update on public.regulatory_contacts for each row execute function public.touch_updated_at();
create trigger regulatory_requirements_touch before update on public.regulatory_requirements for each row execute function public.touch_updated_at();
create trigger audit_regulatory_contacts after insert or update or delete on public.regulatory_contacts for each row execute function public.audit_row();
create trigger audit_regulatory_requirements after insert or update or delete on public.regulatory_requirements for each row execute function public.audit_row();
