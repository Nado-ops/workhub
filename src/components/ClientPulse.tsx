import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { inView, type CampusView, type PlanItem } from '../lib/campuses'
import ColumnChart from './charts/ColumnChart'
import PlanProgress from './PlanProgress'

interface TicketDates { created_at: string; resolved_at: string | null; campus_id?: string | null }
const MONTHS = 6
const PAGE = 1000 // the most rows the database sends at once

/** Every ticket raised or solved since a date, a page at a time so a busy client's count isn't cut off. */
async function ticketsSince(clientId: string, since: string): Promise<TicketDates[]> {
  const all: TicketDates[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('tickets').select('*').eq('client_id', clientId)
      .or(`created_at.gte.${since},resolved_at.gte.${since}`).order('id').range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    all.push(...((data ?? []) as TicketDates[]))
    if ((data ?? []).length < PAGE) return all
  }
}

/** The small dashboard at the top of a client's (or campus's) overview: the numbers, tickets per month and the plan's progress. */
export default function ClientPulse({ clientId, view, openTickets, projects, problems, plan, planReady, onPlan }: {
  clientId: string; view: CampusView; openTickets: number; projects: { progress: number }[]; problems: number
  plan: PlanItem[]; planReady: boolean; onPlan: () => void
}) {
  const [tickets, setTickets] = useState<TicketDates[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    const now = new Date()
    ticketsSince(clientId, new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1), 1).toISOString())
      .then((rows) => { if (current) setTickets(rows) })
      .catch((e: Error) => { if (current) setError(e.message) })
    return () => { current = false }
  }, [clientId])

  const months = useMemo(() => {
    const rows = (tickets ?? []).filter((t) => inView(view, t.campus_id))
    const now = new Date()
    return Array.from({ length: MONTHS }, (_, n) => {
      const start = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1) + n, 1)
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
      const within = (d: string | null) => !!d && new Date(d) >= start && new Date(d) < end
      return {
        label: start.toLocaleDateString('en-ZA', { month: 'short' }),
        raised: rows.filter((t) => within(t.created_at)).length,
        solved: rows.filter((t) => within(t.resolved_at)).length,
      }
    })
  }, [tickets, view])

  const average = projects.length ? Math.round(projects.reduce((sum, p) => sum + p.progress, 0) / projects.length) : null
  const done = plan.filter((i) => i.status === 'done').length
  return (
    <section aria-label="Dashboard" className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
        <Figure label="Active projects" value={projects.length} note={average === null ? 'none running' : `${average}% done on average`} />
        <Figure label="Open tickets" value={openTickets} note={tickets ? `${months[MONTHS - 1].solved} solved this month` : ''} />
        {planReady && <Figure label="5-year plan" value={plan.length ? `${Math.round((done / plan.length) * 100)}%` : 0} note={plan.length ? `${done} of ${plan.length} done` : 'nothing planned yet'} />}
        {planReady && <Figure label="Equipment problems" value={problems} note={problems ? 'needs attention' : 'nothing reported'} bad={problems > 0} />}
      </dl>
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 className="mb-2 text-lg font-semibold">Tickets per month</h2>
          {error ? <p className="text-sm text-danger">{error}</p> : tickets && (
            <ColumnChart labels={months.map((m) => m.label)} unit=" tickets" empty="No tickets in the last 6 months."
              series={[{ name: 'Raised', values: months.map((m) => m.raised) }, { name: 'Solved', values: months.map((m) => m.solved) }]} />
          )}
        </div>
        {planReady && (
          <div className="min-w-0">
            <h2 className="mb-2 text-lg font-semibold">Progress on the 5-year plan</h2>
            <PlanProgress items={plan} />
            <button className="mt-2 min-h-9 cursor-pointer text-sm text-accent-text hover:underline" onClick={onPlan}>{plan.length ? 'Open the plan' : 'Start the plan'}</button>
          </div>
        )}
      </div>
    </section>
  )
}

function Figure({ label, value, note, bad }: { label: string; value: number | string; note: string; bad?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-soft">{label}</dt>
      <dd className={`mt-1.5 font-display text-4xl leading-none ${bad ? 'text-danger' : ''}`}>{value}</dd>
      <dd className="mt-1.5 text-xs text-muted">{note}</dd>
    </div>
  )
}
