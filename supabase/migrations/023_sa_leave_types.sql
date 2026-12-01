-- =====================================================================
-- 023 — South African leave types
--
-- The leave_type list from migration 001 had annual, sick, family
-- responsibility and unpaid leave. This adds the other leave the Basic
-- Conditions of Employment Act (BCEA) gives employees:
--   • maternity — 4 consecutive months per birth
--   • parental  — 10 consecutive days per birth (the parent who didn't give birth)
--
-- Nothing else changes: existing requests keep their type (old rows were
-- all 'annual' by default), and the RLS policies on leave_requests already
-- cover every type.
--
-- Run this once in the Supabase SQL Editor.
-- =====================================================================

alter type public.leave_type add value if not exists 'maternity';
alter type public.leave_type add value if not exists 'parental';
