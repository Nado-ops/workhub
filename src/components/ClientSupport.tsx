import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSiteWord } from '../lib/siteWord'
import { inView, withCampus, type CampusView } from '../lib/campuses'
import type { Ticket } from '../lib/types'
import { STATUS_LABEL, STATUS_STYLE, ticketRef, timeAgo } from '../lib/format'

type Row = Ticket & {
  campus?: { name: string } | null
  assignee: { full_name: string } | null
  closer: { full_name: string } | null
}

const DONE = ['resolved', 'closed']

/** Monday 00:00 of this week, in the browser's time. */
function startOfWeek() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // getDay(): Sunday = 0, so shift to make Monday the start
  return d
}

function startOfMonth() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

/** Count rows per person name, biggest first. */
function countBy(rows: Row[], name: (r: Row) => string) {
  const map = new Map<string, Row[]>()
  for (const r of rows) {
    const key = name(r)
    map.set(key, [...(map.get(key) ?? []), r])
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length)
}

/**
 * One client's support at a glance (shown on the Clients page): open tickets by who's handling them,
 * and who closed tickets this week and this month. Freshdesk tickets (e.g. TOGI's) are included,
 * because the Freshdesk sync saves them as normal Work Hub tickets.
 * Fair reporting: a closed ticket counts for who CLOSED it (resolved_by), else the assignee.
 */
export default function ClientSupport({ clientId, view: campusView = null }: { clientId: string; view?: CampusView }) {
  const word = useSiteWord()
  const [allRows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const monthStart = startOfMonth().toISOString()
    withCampus((campus) => supabase.from('tickets')
      .select(`*, ${campus}assignee:profiles!tickets_assignee_id_fkey(full_name), closer:profiles!tickets_resolved_by_fkey(full_name)`)
      .eq('client_id', clientId)
      // still open, or closed since the 1st of this month
      .or(`status.not.in.(resolved,closed),resolved_at.gte.${monthStart}`)
      .order('created_at', { ascending: false })
      .limit(500))
      .then(({ data, error }) => {
        if (error) setError(error.message)
        setRows((data as Row[] | null) ?? [])
        setLoading(false)
      })
  }, [clientId])

  const view = useMemo(() => {
    const rows = allRows.filter((r) => inView(campusView, r.campus_id))
    const week = startOfWeek().getTime()
    const open = rows.filter((r) => !DONE.includes(r.status))
    const closedMonth = rows.filter((r) => DONE.includes(r.status) && r.resolved_at)
    const closedWeek = closedMonth.filter((r) => new Date(r.resolved_at!).getTime() >= week)
    const closerName = (r: Row) => r.closer?.full_name ?? r.assignee?.full_name ?? 'Not recorded'
    return {
      open,
      closedWeek,
      closedMonth,
      handling: countBy(open, (r) => r.assignee?.full_name ?? 'Not assigned yet'),
      closersWeek: countBy(closedWeek, closerName),
      closersMonth: countBy(closedMonth, closerName),
      byCampus: campusView === null && rows.some((r) => r.campus)
        ? countBy(open, (r) => r.campus?.name ?? 'Whole client / not set')
        : [],
      fromFreshdesk: rows.some((r) => r.external_source === 'freshdesk'),
    }
  }, [allRows, campusView])

  if (loading) return <p className="border-t border-line pt-4 text-sm text-muted">Loading support…</p>

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Support</h3>
        {view.fromFreshdesk && <span className="pill bg-info-soft text-info">Includes Freshdesk</span>}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Open now" value={view.open.length} />
        <Stat label="Closed this week" value={view.closedWeek.length} />
        <Stat label="Closed this month" value={view.closedMonth.length} />
      </dl>

      {view.byCampus.length > 0 && (
        <section aria-label={`Open tickets by ${word.one}`}>
          <p className="mb-2 text-sm font-semibold">Open by {word.one}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {view.byCampus.map(([campus, list]) => (
              <li key={campus} className="flex justify-between gap-2"><span>{campus}</span><span className="font-medium">{list.length}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Who is handling what">
        <p className="mb-2 text-sm font-semibold">Who’s handling what</p>
        {view.handling.length === 0 && <p className="text-sm text-muted">No open tickets.</p>}
        <ul className="flex flex-col gap-3">
          {view.handling.map(([person, list]) => (
            <li key={person}>
              <p className="text-sm font-medium">{person} <span className="text-muted">· {list.length} open</span></p>
              <ul className="mt-1 flex flex-col gap-1">
                {list.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link to={`/app/tickets/${t.id}`} className="min-w-0 truncate text-soft no-underline hover:text-accent-text">
                      {ticketRef(t.id)} · {t.title}{t.campus && <span className="text-muted"> · {t.campus.name}</span>}
                    </Link>
                    <span className={`pill shrink-0 ${STATUS_STYLE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                  </li>
                ))}
                {list.length > 5 && <li className="text-xs text-muted">and {list.length - 5} more</li>}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Who closed tickets" className="grid gap-4 sm:grid-cols-2">
        <Closers title="Closed this week" rows={view.closersWeek} />
        <Closers title="Closed this month" rows={view.closersMonth} />
      </section>

      {view.closedMonth[0] && (
        <p className="text-xs text-muted">Last closed {timeAgo(view.closedMonth.map((r) => r.resolved_at!).sort().at(-1)!)}.</p>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line px-2 py-3">
      <dd className="font-display text-2xl">{value}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  )
}

function Closers({ title, rows }: { title: string; rows: [string, Row[]][] }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{title}</p>
      {rows.length === 0 && <p className="text-sm text-muted">None yet.</p>}
      <ul className="flex flex-col gap-1 text-sm">
        {rows.map(([person, list]) => (
          <li key={person} className="flex justify-between gap-2">
            <span>{person}</span>
            <span className="font-medium">{list.length}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
