-- =====================================================================
-- Work Hub — step 22: Study library
-- Paste into Supabase → SQL Editor → New query → Run (after 021).
--
-- A private place to keep study content organised:
--   course  →  unit  →  topic (notes + files)
--
-- Like study reminders, everything here is OWNER ONLY: nobody else,
-- not even another admin, can see your courses, notes or files.
--
-- Files go in a new PRIVATE bucket `study-files`, path:
--   <user id>/<topic id>/<file>
-- PDFs, images, Word, PowerPoint and plain text, up to 25 MB each.
-- =====================================================================

create table public.study_courses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  name        text not null,
  -- e.g. "Certificate in Business Management" — groups courses on the page
  programme   text,
  due_on      date,          -- summative / final deadline, if there is one
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.study_units (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  course_id   uuid not null references public.study_courses (id) on delete cascade,
  name        text not null,
  opens_on    date,          -- some units only open later (e.g. 29 Dec)
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.study_topics (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  unit_id     uuid not null references public.study_units (id) on delete cascade,
  title       text not null,
  notes       text,          -- your own summary, in your own words
  done        boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index study_units_course_idx on public.study_units (course_id, sort);
create index study_topics_unit_idx  on public.study_topics (unit_id, sort);

-- Keep updated_at fresh when notes change
create or replace function public.study_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger study_topics_touch before update on public.study_topics
  for each row execute function public.study_touch();


-- ---------- Row Level Security: owner only ----------
alter table public.study_courses enable row level security;
alter table public.study_units   enable row level security;
alter table public.study_topics  enable row level security;

create policy "study courses: owner only" on public.study_courses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A unit must also hang off one of YOUR courses (stops linking into someone else's)
create policy "study units: owner only" on public.study_units for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and exists (select 1 from public.study_courses c where c.id = course_id and c.user_id = auth.uid()));

create policy "study topics: owner only" on public.study_topics for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and exists (select 1 from public.study_units u where u.id = unit_id and u.user_id = auth.uid()));


-- ---------- Storage: private bucket, your own folder only ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-files', 'study-files', false, 26214400, array[
  'application/pdf',
  'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'text/plain'
])
on conflict (id) do nothing;

create policy "study-files: owner all" on storage.objects for all to authenticated
  using (bucket_id = 'study-files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'study-files' and (storage.foldername(name))[1] = auth.uid()::text);
