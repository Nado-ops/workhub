import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { leaveBalances, type LeaveRow } from '../lib/leave'
import { todayISO } from '../lib/format'

/**
 * "Your leave" on the dashboard: how many days you have left of each leave type,
 * all at once (annual, sick, family responsibility, plus any other type you've used).
 * Same counting as HR & people (src/lib/leave.ts), so the numbers always match.
 */
export default function MyLeaveCard() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<LeaveRow[]>([])
  const [startedOn, setStartedOn] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    // Go back 4 years so the 3-year sick leave cycle is covered.
    const since = `${Number(todayISO().slice(0, 4)) - 4}-01-01`
    supabase.from('leave_requests').select('type, status, start_date, days')
      .eq('user_id', profile.id).in('status', ['approved', 'waiting']).gte('start_date', since)
      .then(({ data }) => setRows((data as LeaveRow[] | null) ?? []))
    supabase.from('profiles').select('started_on').eq('id', profile.id).single()
      .then(({ data }) => setStartedOn((data as { started_on: string | null } | null)?.started_on ?? null))
  }, [profile])

  const balances = leaveBalances(rows, startedOn)
  const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">Your leave</h2>
          <p className="text-xs text-muted">Days left in your current leave cycle</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link to="/app/leave-rules" className="inline-flex items-center gap-1.5 text-accent-text no-underline">
            <BookOpen size={15} strokeWidth={1.75} aria-hidden="true" />Know your leave rights
          </Link>
          <Link to="/app/hr" className="text-accent-text no-underline">Request leave</Link>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        {balances.map((b) => {
          const low = b.left !== null && b.allowance !== null && b.left < Math.min(3, b.allowance)
          const pct = b.allowance ? Math.min(100, Math.max(0, (b.used / b.allowance) * 100)) : 0
          return (
            <div key={b.type} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <p className="text-xs text-muted">{b.label}</p>
              <p className={`mt-1.5 font-display text-4xl leading-none ${low ? 'text-warn' : ''}`}>
                {b.left ?? b.used}
                <span className="ml-1.5 font-sans text-sm text-muted">
                  {b.allowance !== null ? `of ${b.allowance} left` : (b.used === 1 ? 'day taken' : 'days taken')}
                </span>
              </p>
              {b.allowance !== null && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
                  <div className={`h-full rounded-full ${low ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
                </div>
              )}
              <p className="mt-2 text-[11px] text-muted">
                {b.period}{b.waiting > 0 ? ` · ${plural(b.waiting)} waiting for approval` : ''}
              </p>
            </div>
          )
        })}
      </div>
    </section>
  )
}
