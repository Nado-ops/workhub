import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Your business details now live in the database (migration 009) and are edited in the app:
// Team & settings → Business details. They're printed on quotes, invoices and reports.
export interface Business {
  name: string
  email: string | null
  phone: string | null
  address: string | null
  vat_number: string | null
  bank_details: string | null
  invoice_note: string | null
}

const EMPTY: Business = { name: '', email: null, phone: null, address: null, vat_number: null, bank_details: null, invoice_note: null }

/** Loads the business details once per page. */
export function useBusiness() {
  const [business, setBusiness] = useState<Business>(EMPTY)
  useEffect(() => {
    supabase.from('business_profile').select('*').maybeSingle()
      .then(({ data }) => { if (data) setBusiness(data as Business) })
  }, [])
  return business
}

/** "email · phone" on one line, skipping empty parts. */
export const contactLine = (b: Business) => [b.email, b.phone].filter(Boolean).join(' · ')

// Leave allowances, used for the balances on HR & people (see src/lib/leave.ts).
// These are the South African legal minimums (BCEA) for someone who works a
// 5-day week. You may give more than this, never less.
//   allowance: days you get per cycle (null = no limit, e.g. unpaid leave)
//   counts:    'working' = Mon–Fri minus public holidays, 'calendar' = every day
//   cycle:     'year' = calendar year, 'three_years' = 36 months from the start date,
//              'per_birth' = per child (we show what was used this calendar year)
export const LEAVE_POLICY = {
  annual:                { allowance: 15,   counts: 'working',  cycle: 'year' },        // 21 consecutive days = 15 working days
  sick:                  { allowance: 30,   counts: 'working',  cycle: 'three_years' }, // 30 days per 3-year cycle
  family_responsibility: { allowance: 3,    counts: 'working',  cycle: 'year' },
  // Maternity and parental leave share ONE pool per birth (Constitutional Court, Van Wyk, 3 Oct 2025):
  // 4 months + 10 days (about 130 calendar days), split between the parents however they like.
  // A single parent / the only employed parent gets 4 consecutive months of it.
  maternity:             { allowance: 130,  counts: 'calendar', cycle: 'per_birth' },   // shared pool, see leave.ts
  parental:              { allowance: 130,  counts: 'calendar', cycle: 'per_birth' },   // same pool
  unpaid:                { allowance: null, counts: 'working',  cycle: 'year' },
} as const
