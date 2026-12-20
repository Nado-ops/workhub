import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { canDo, useAuth } from '../../auth/AuthProvider'
import { rand, slaClock, ticketRef } from '../../lib/format'
import type { Doc, DocTotals, Ticket } from '../../lib/types'
import ColumnChart from '../../components/charts/ColumnChart'
import BarList from '../../components/charts/BarList'
import Rotator from '../../components/Rotator'

type Row = Ticket & { client: { name: string } | null }
type Flow = Pick<Ticket, 'id' | 'created_at' | 'updated_at' | 'status'> & { resolved_at: string | null }
interface DealRow {
  id: string; company: string; stage: string; amount: number; next_step: string | null
  owner: { full_name: string } | null // the team member working on it
}

const STAGES = [
  { key: 'lead', label: 'Lead' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'proposal_sent', label: 'Proposal sent' },
  { key: 'negotiation', label: 'Negotiation' },
]

/** Monday 00:00 of the week `back` weeks ago. */
function weekStart(back: number) {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - back * 7)
  return d
}

/** The admin & staff home page, built from live data. Staff see their own tickets. */
export default function Overview() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [tickets, setTickets] = useState<Row[]>([])
  const [clientCount, setClientCount] = useState(0)
  const [projectCount, setProjectCount] = useState(0)
  const [flow, setFlow] = useState<Flow[]>([])
  const [deals, setDeals] = useState<DealRow[]>([])
  const [invoices, setInvoices] = useState<Pick<Doc, 'id' | 'issue_date' | 'paid_at' | 'status'>[]>([])
  const [totals, setTotals] = useState<Record<string, number>>({})
  const seesMoney = canDo(profile, 'finance')

  useEffect(() => {
    let q = supabase.from('tickets').select('*, client:clients(name)').not('status', 'in', '(resolved,closed)').order('due_at')
    if (!isAdmin && profile) q = q.eq('assignee_id', profile.id)
    q.then(({ data }) => setTickets((data as Row[] | null) ?? []))
    supabase.from('clients').select('id', { count: 'exact', head: true }).then(({ count }) => setClientCount(count ?? 0))
    supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'active').then(({ count }) => setProjectCount(count ?? 0))

    // Chart data. Staff see their own tickets; admins see everyone's.
    const since = weekStart(7).toISOString()
    let f = supabase.from('tickets').select('id, created_at, updated_at, status, resolved_at').or(`created_at.gte.${since},resolved_at.gte.${since}`)
    if (!isAdmin && profile) f = f.eq('assignee_id', profile.id)
    f.then(({ data }) => setFlow((data as Flow[] | null) ?? []))
    supabase.from('deals').select('id, company, stage, amount, next_step, owner:profiles!deals_owner_id_fkey(full_name)').in('stage', STAGES.map((x) => x.key))
      .then(({ data }) => setDeals((data as DealRow[] | null) ?? []))
  }, [isAdmin, profile])

  useEffect(() => {
    if (!seesMoney) return
    const from = new Date(); from.setDate(1); from.setMonth(from.getMonth() - 5)
    const fromISO = from.toISOString().slice(0, 10)
    supabase.from('documents').select('id, issue_date, paid_at, status').eq('kind', 'invoice').neq('status', 'draft').neq('status', 'cancelled')
      .or(`issue_date.gte.${fromISO},paid_at.gte.${fromISO}`)
      .then(({ data }) => setInvoices((data as Pick<Doc, 'id' | 'issue_date' | 'paid_at' | 'status'>[] | null) ?? []))
    supabase.from('document_totals').select('*')
      .then(({ data }) => setTotals(Object.fromEntries(((data as DocTotals[] | null) ?? []).map((t) => [t.document_id, Number(t.total)]))))
  }, [seesMoney])

  const clocks = tickets.map((t) => ({ t, c: slaClock(t.due_at, t.status) }))
  const urgent = clocks.filter(({ c }) => c.risk === 'breach' || c.risk === 'soon')
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const first = (profile?.full_name || '').split(' ')[0]

  // Tickets opened vs solved, last 8 weeks (Monday to Sunday).
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = weekStart(7 - i), end = weekStart(6 - i)
    const inWeek = (iso: string | null) => !!iso && new Date(iso) >= start && new Date(iso) < end
    const solvedAt = (t: Flow) => t.resolved_at ?? (['resolved', 'closed'].includes(t.status) ? t.updated_at : null)
    return {
      label: start.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }),
      opened: flow.filter((t) => inWeek(t.created_at)).length,
      solved: flow.filter((t) => inWeek(solvedAt(t))).length,
    }
  })

  const stages = STAGES.map((st) => {
    const list = deals.filter((d) => d.stage === st.key)
    return {
      label: st.label, value: list.reduce((n, d) => n + Number(d.amount), 0), sub: `${list.length} ${list.length === 1 ? 'deal' : 'deals'}`,
      deals: [...list].sort((a, b) => Number(b.amount) - Number(a.amount)), // biggest first
    }
  })
  // Pipeline card slides: the overview first, then one per stage that has deals.
  const slides = [{ label: 'All stages' }, ...stages.filter((st) => st.deals.length > 0)]

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i))
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const sum = (list: typeof invoices) => list.reduce((n, x) => n + (totals[x.id] ?? 0), 0)
    return {
      label: d.toLocaleDateString('en-ZA', { month: 'short' }),
      invoiced: sum(invoices.filter((x) => x.issue_date.startsWith(key))),
      paid: sum(invoices.filter((x) => x.status === 'paid' && (x.paid_at ?? '').startsWith(key))),
    }
  })

  const dueToday = clocks.filter(({ c }) => ['breach', 'soon', 'today'].includes(c.risk)).length

  const kpis = [
    { label: isAdmin ? 'Open tickets' : 'My open tickets', sub: 'Not solved yet', value: tickets.length, to: '/app/tickets', icon: 'M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3ZM14 4v12' },
    { label: 'Late or due within 4 h', sub: urgent.length ? 'Look at these first' : 'All on track', value: urgent.length, to: '/app/tickets', risk: urgent.length > 0, icon: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { label: 'Clients', sub: 'Companies you look after', value: clientCount, to: '/app/clients', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6' },
    { label: 'Active projects', sub: 'In progress now', value: projectCount, to: '/app/projects', icon: 'M3 7h7l2 2h9v11H3ZM3 7V4h7l2 3' },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Greeting: small date line, big serif hello, a one-line summary and the two most-used shortcuts. */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-1 pb-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">{new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-2">{greeting}{first ? `, ${first}` : ''}</h1>
          <p className="mt-2 text-sm text-muted">
            {dueToday === 0 ? 'Nothing is due today' : `${dueToday} ${dueToday === 1 ? 'ticket needs' : 'tickets need'} you today`} · {tickets.length} open {tickets.length === 1 ? 'ticket' : 'tickets'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/app/calendar" className="btn-ghost no-underline">Calendar</Link>
          <Link to="/app/my-work" className="btn-primary no-underline">My work →</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className={`card group p-4 no-underline text-text transition-colors hover:border-line-2 md:p-5 ${k.risk ? 'border-danger/40' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <span className={`grid size-9 place-items-center rounded-full ${k.risk ? 'bg-danger-soft text-danger' : 'bg-raised text-soft'}`}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={k.icon} /></svg>
              </span>
              <span aria-hidden="true" className="text-muted transition-transform group-hover:translate-x-0.5">→</span>
            </div>
            <p className={`mt-4 text-3xl font-semibold tabular-nums md:text-4xl ${k.risk ? 'text-danger' : ''}`}>{k.value}</p>
            <p className="mt-1 text-sm font-medium">{k.label}</p>
            <p className="text-xs text-muted">{k.sub}</p>
          </Link>
        ))}
      </div>

      <section className="card p-5">
        <h2 className="font-semibold">Needs you today</h2>
        {clocks.filter(({ c }) => ['breach', 'soon', 'today'].includes(c.risk)).length === 0 && (
          <p className="mt-3 text-sm text-muted">Nothing is due today.</p>
        )}
        {clocks.filter(({ c }) => ['breach', 'soon', 'today'].includes(c.risk)).map(({ t, c }) => (
          <Link key={t.id} to={`/app/tickets/${t.id}`} className="mt-3 flex items-center gap-3 border-t border-line pt-3 no-underline text-text">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t.title}</p>
              <p className="text-xs text-muted">{ticketRef(t.id)} · {t.client?.name}</p>
            </div>
            <span className={`text-sm ${c.tone}`}>{c.text}</span>
          </Link>
        ))}
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <section className="card min-w-0 flex-[1.3_1_420px] p-5">
          <h2 className="font-semibold">{isAdmin ? 'Tickets' : 'My tickets'}: opened vs solved</h2>
          <p className="mb-3 text-xs text-muted">Last 8 weeks, by week starting Monday</p>
          <ColumnChart labels={weeks.map((w) => w.label)} unit=" tickets" empty="No tickets in the last 8 weeks."
            series={[{ name: 'Opened', values: weeks.map((w) => w.opened) }, { name: 'Solved', values: weeks.map((w) => w.solved) }]} />
        </section>
        <section className="card min-w-0 flex-[1_1_320px] p-5">
          <h2 className="font-semibold">Open pipeline by stage</h2>
          <p className="mb-3 text-xs text-muted">{deals.length === 0 ? 'Deals that are not won or lost yet' : rand(stages.reduce((n, x) => n + x.value, 0))} {deals.length > 0 && 'across'} {deals.length > 0 && `${deals.length} open ${deals.length === 1 ? 'deal' : 'deals'}`}</p>
          {deals.length === 0 ? (
            <BarList rows={stages} format={rand} empty="No open deals yet. Leads from your website forms will show here." />
          ) : (
            <Rotator
              bare
              count={slides.length}
              labels={slides.map((x) => x.label)}
              header={(i) => <p className="truncate text-sm font-medium">{slides[i].label}{i > 0 && 'value' in slides[i] ? <span className="font-normal text-muted"> · {rand(slides[i].value)}</span> : ''}</p>}
            >
              {(i) => {
                const slide = slides[i]
                if (!('deals' in slide)) return <div className="mt-2"><BarList rows={stages} format={rand} /></div>
                const shown = slide.deals.slice(0, 5)
                return (
                  <div className="mt-2">
                    {shown.map((d) => (
                      <div key={d.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{d.company}</p>
                          <p className="truncate text-xs text-muted">{d.owner?.full_name || 'Not assigned'}{d.next_step ? ` · ${d.next_step}` : ''}</p>
                        </div>
                        <span className="whitespace-nowrap text-sm font-medium">{rand(Number(d.amount))}</span>
                      </div>
                    ))}
                    {slide.deals.length > shown.length && <p className="pt-1 text-xs text-muted">+ {slide.deals.length - shown.length} more in this stage</p>}
                  </div>
                )
              }}
            </Rotator>
          )}
          <Link to="/app/pipeline" className="mt-3 inline-block text-sm text-accent-text">Open the pipeline →</Link>
        </section>
      </div>

      {seesMoney && (
        <section className="card p-5">
          <h2 className="font-semibold">Invoiced vs paid</h2>
          <p className="mb-3 text-xs text-muted">Last 6 months. Invoiced counts the issue date; paid counts the day the money came in.</p>
          <ColumnChart labels={months.map((m) => m.label)} format={rand} empty="No invoices sent in the last 6 months."
            series={[{ name: 'Invoiced', values: months.map((m) => m.invoiced) }, { name: 'Paid', values: months.map((m) => m.paid) }]} />
        </section>
      )}
    </div>
  )
}
