-- =====================================================================
-- 039: Let the app open the infrastructure and 5-year plan tables
-- Run this once in the Supabase SQL Editor (after 038). Safe to run again. No data is changed.
--
-- 038 made the tables and their access rules, but this project doesn't give the app access to a
-- new table automatically. These lines do. Who may see which rows is still decided by the rules in 038.
-- =====================================================================
grant select, insert, update, delete on public.client_assets, public.client_plans to authenticated;
revoke all on public.client_assets, public.client_plans from anon;
grant all on public.client_assets, public.client_plans to service_role;

notify pgrst, 'reload schema';
