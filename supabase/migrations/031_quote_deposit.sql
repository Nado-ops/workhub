-- =====================================================================
-- 031 — Deposit on quotes ("work starts once 50% is paid")
--
-- What this does:
--   • documents.deposit_percent — how much the client must pay before work
--     starts (0 = no deposit, 50 = half, 100 = everything upfront).
--     The quote shows the amount and says work only starts once it's paid.
--
-- Safe to run: it only ADDS one column (existing quotes get 0 = no deposit).
-- Nothing existing is changed or deleted. Run it once.
-- =====================================================================

alter table public.documents
  add column if not exists deposit_percent int not null default 0
  check (deposit_percent between 0 and 100);
