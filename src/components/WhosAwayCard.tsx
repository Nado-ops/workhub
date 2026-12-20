import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarOff, Inbox } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTeam } from '../lib/team'
import { LEAVE_LABEL, type LeaveType } from '../lib/leave'
import { todayISO } from '../lib/format'

/**
 * Managers (admins and people with the HR power), on the dashboard:
 * who is on approved leave today and in the next 7 days, and how many
 * leave requests are waiting for a decision.
 */
interface Away { id: string; user_id: string; type: LeaveType; start_date: string; end_date: string }

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const nice = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' })

export default function WhosAwayCard() {
  const team = useTeam()
  const [away, setAway] = useState<Away[]>([])
  const [waiting, setWaiting] = useState(0)
  const today = todayISO()
  const weekEnd = addDays(today, 7)

  useEffect(() => {
    // Approved leave that overlaps today … 7 days from now.
    supabase.from('leave_requests').select('id, user_id, type, start_date, end_date')
      .eq('status', 'approved').lte('start_date', weekEnd).gte('end_date', today).order('start_date')
      .then(({ data }) => setAway((data as Away[] | null) ?? []))
    supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'waiting')
      .then(({ count }) => setWaiting(count ?? 0))
  }, [today, weekEnd])

  const name = (id: string) => team.find((m) => m.id === id)?.full_name || 'Someone'
  const offToday = away.filter((a) => a.start_date <= today)
  const later = away.filter((a) => a.start_date > today)

  const row = (a: Away, now: boolean) => (
    <li key={a.id} className="flex items-center gap-3 border-t border-white/[0.06] py-2.5 first:border-t-0">
      <span className={`size-2 shrink-0 rounded-full ${now ? 'bg-warn' : 'bg-info'}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name(a.user_id)}</span>
        <span className="block text-xs text-muted">{LEAVE_LABEL[a.type]}</span>
      </span>
      <span className="text-right text-xs text-soft">
        {now ? <>Back after {nice(a.end_date)}</> : <>{nice(a.start_date)} to {nice(a.end_date)}</>}
      </span>
    </li>
  )

  return (
    <section className="card flex min-w-0 flex-col p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><CalendarOff size={17} strokeWidth={1.75} aria-hidden="true" className="text-accent-text" />Who’s away</h2>
          <p className="text-xs text-muted">Approved leave today and in the next 7 days</p>
        </div>
        {waiting > 0 && (
          <Link to="/app/hr" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-badge px-3 py-1 text-xs font-bold text-badge-ink no-underline">
            <Inbox size={13} strokeWidth={2} aria-hidden="true" />{waiting} to approve
          </Link>
        )}
      </div>
      <p className="mt-4 text-[11px] font-semibold tracking-wide text-muted uppercase">Off today ({offToday.length})</p>
      <ul className="mt-1">
        {offToday.length === 0 && <li className="py-2 text-sm text-muted">Everyone is in today.</li>}
        {offToday.map((a) => row(a, true))}
      </ul>
      <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted uppercase">Coming up ({later.length})</p>
      <ul className="mt-1">
        {later.length === 0 && <li className="py-2 text-sm text-muted">No leave booked this week.</li>}
        {later.map((a) => row(a, false))}
      </ul>
      <Link to="/app/leave-rules#managers" className="mt-auto pt-4 text-sm text-accent-text no-underline">Your duties as a manager</Link>
    </section>
  )
}
