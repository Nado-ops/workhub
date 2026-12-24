-- =====================================================================
-- 040: What a client calls its places
-- Run this once in the Supabase SQL Editor (after 039). Safe to run again. No data is changed.
--
-- A school has campuses, a shop group has shops, a company has branches or offices. The places themselves stay in
-- public.campuses (032); this only stores which word the screens use for this client.
-- =====================================================================
alter table public.clients add column if not exists site_word text not null default 'campus'
  check (site_word in ('campus', 'school', 'shop', 'branch', 'office', 'site'));

notify pgrst, 'reload schema';
