import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { listClients } from '../../lib/clients'
import { canDo, useAuth } from '../../auth/AuthProvider'
import { rand, slaClock, ticketRef } from '../../lib/format'
import type { Doc, DocTotals, Ticket } from '../../lib/types'
import ColumnChart from '../../components/charts/ColumnChart'
import BarList from '../../components/charts/BarList'
import Rotator from '../../components/Rotator'
import { Activity, CalendarDays, FolderKanban, Funnel, Plus, Ticket as TicketIcon, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import AreaChart from '../../components/charts/AreaChart'
import { ChampionsCard, TeamPulse, useTeamPulse } from '../../components/TeamPulse'
import MyLeaveCard from '../../components/MyLeaveCard'
import WhosAwayCard from '../../components/WhosAwayCard'

type Row = Ticket & { client: { name: string } | null; assignee: { full_name: string } | null }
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
  const pulse = useTeamPulse(isAdmin) // admins: who's carrying what (Team today + champions)
  const [eventsToday, setEventsToday] = useState(0)
  const [unread, setUnread] = useState(0)
  const [series, setSeries] = useState<'solved' | 'opened'>('solved') // which line the big chart shows
  const [scope, setScope] = useState<'all' | 'mine'>('all') // admins: everyone's tickets or just theirs

  useEffect(() => {
    let q = supabase.from('tickets').select('*, client:clients(name), assignee:profiles!tickets_assignee_id_fkey(full_name)').not('status', 'in', '(resolved,closed)').order('due_at')
    if (!isAdmin && profile) q = q.eq('assignee_id', profile.id)
    q.then(({ data }) => setTickets((data as Row[] | null) ?? []))
    listClients().then((list) => setClientCount(list.filter((c) => !c.archived).length))
    supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'active').then(({ count }) => setProjectCount(count ?? 0))

    // Chart data. Staff see their own tickets; admins see everyone's.
    const since = weekStart(7).toISOString()
    let f = supabase.from('tickets').select('id, created_at, updated_at, status, resolved_at').or(`created_at.gte.${since},resolved_at.gte.${since}`)
    if ((!isAdmin || scope === 'mine') && profile) f = f.eq('assignee_id', profile.id)
    f.then(({ data }) => setFlow((data as Flow[] | null) ?? []))
    supabase.from('deals').select('id, company, stage, amount, next_step, owner:profiles!deals_owner_id_fkey(full_name)').in('stage', STAGES.map((x) => x.key))
      .then(({ data }) => setDeals((data as DealRow[] | null) ?? []))

    // For the line under the greeting: events today and unread notifications.
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const end = new Date(start); end.setDate(end.getDate() + 1)
    supabase.from('events').select('id', { count: 'exact', head: true }).gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString())
      .then(({ count }) => setEventsToday(count ?? 0))
    supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
      .then(({ count }) => setUnread(count ?? 0))
  }, [isAdmin, profile, scope])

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

  const dueToday = clocks.filter(({ c }) => ['breach', 'soon', 'today'].includes(c.risk))

  // Numbers for the big chart and the dial.
  const solvedTotal = weeks.reduce((n, w) => n + w.solved, 0)
  const openedTotal = weeks.reduce((n, w) => n + w.opened, 0)
  const thisWeek = weeks[weeks.length - 1]
  const lastWeek = weeks[weeks.length - 2]
  // Real differences ("2 more than last week"), not percentages: with small numbers a % jumps around and looks fake.
  const bigChange = thisWeek[series] - lastWeek[series]
  const openedChange = thisWeek.opened - lastWeek.opened

  // Staff: their own open tickets grouped by priority.
  const lateIds = new Set(urgent.map(({ t }) => t.id))
  const groupBy = (key: (t: Row) => string) => {
    const map = new Map<string, { label: string; open: number; late: number }>()
    for (const t of tickets) {
      const k = key(t)
      const row = map.get(k) ?? { label: k, open: 0, late: 0 }
      row.open++
      if (lateIds.has(t.id)) row.late++
      map.set(k, row)
    }
    return [...map.values()].sort((a, b) => b.open - a.open)
  }
  const load = groupBy((t) => { const p = t.priority ?? 'normal'; return p.charAt(0).toUpperCase() + p.slice(1) })
  const loadMax = Math.max(1, ...load.map((r) => r.open))
  const pipelineValue = stages.reduce((n, x) => n + x.value, 0)
  const STAGE_COLOURS = ['bg-accent', 'bg-badge', 'bg-violet', 'bg-success']
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  return (
    <div className="flex flex-col gap-5">
      {/* Greeting: peach date line, big serif hello, what needs you, and two shortcuts. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.14em] text-eyebrow uppercase">{new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-2">{greeting}{first ? `, ${first}` : ''}</h1>
          <p className="mt-2 text-sm text-muted">
            {plural(dueToday.length, 'thing needs', 'things need')} you, {plural(eventsToday, 'event', 'events')} today and {plural(unread, 'unread notification', 'unread notifications')}.
          </p>
        </div>
        <div className="flex gap-2.5">
          <Link to="/app/calendar" className="btn-ghost h-11 px-5 no-underline"><CalendarDays size={16} strokeWidth={1.75} aria-hidden="true" />Calendar</Link>
          <Link to="/app/tasks" className="btn-primary h-11 px-5 no-underline"><Plus size={16} strokeWidth={2} aria-hidden="true" />New task</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-stretch gap-5">
        {/* The big card: a serif number, a Solved/Opened switch and a smooth line of the last 8 weeks. */}
        <section className="card min-w-0 flex-[1.7_1_480px] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold tracking-[0.12em] text-muted uppercase">{isAdmin && scope === 'all' ? 'Tickets' : 'My tickets'} {series} · last 8 weeks</p>
              <p className="mt-1 flex items-center gap-3">
                <span className="font-display text-5xl leading-none">{(series === 'solved' ? solvedTotal : openedTotal).toLocaleString('en-ZA')}</span>
                <Trend value={bigChange} goodWhenUp={series === 'solved'} />
              </p>
              <p className="mt-2 text-xs text-muted">{thisWeek[series]} this week · {series === 'solved' ? `${openedTotal} opened` : `${solvedTotal} solved`} over 8 weeks</p>
            </div>
            <div className="flex items-center gap-2">
              <div role="group" aria-label="Show" className="flex rounded-full border border-white/10 bg-white/[0.04] p-1">
                {(['solved', 'opened'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={series === k} onClick={() => setSeries(k)}
                    className={`h-8 cursor-pointer rounded-full px-4 text-xs font-semibold capitalize transition-colors ${series === k ? 'bg-gradient-to-b from-accent-hi to-accent text-accent-ink shadow-sm' : 'text-muted hover:text-text'}`}>{k}</button>
                ))}
              </div>
              <Link to="/app/tickets" className="btn-primary h-10 px-4 text-xs no-underline"><TicketIcon size={14} strokeWidth={1.75} aria-hidden="true" />Tickets</Link>
            </div>
          </div>
          {isAdmin && (
            <div className="mt-4 flex flex-wrap gap-2">
              {([['all', 'Everyone'], ['mine', 'Assigned to me']] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}
                  className={`h-8 cursor-pointer rounded-full border px-3.5 text-xs font-medium transition-colors ${scope === k ? 'border-transparent bg-accent text-accent-ink' : 'border-white/10 bg-white/[0.03] text-soft hover:text-text'}`}>{label}</button>
              ))}
            </div>
          )}
          <div className="mt-4">
            <AreaChart label={`Tickets ${series} per week`} labels={weeks.map((w) => w.label)} values={weeks.map((w) => w[series])} />
          </div>
        </section>

        {/* Admins: today's champions and who needs a hand. Staff: their own tickets by priority. */}
        {isAdmin ? <ChampionsCard rows={pulse.rows} unassigned={pulse.unassigned} looseTasks={pulse.looseTasks} daily={pulse.daily} /> : (
        <section className="card flex min-w-0 flex-[1_1_300px] flex-col p-6">
          <h2 className="font-semibold">My tickets by priority</h2>
          <p className="text-xs text-muted">Your open tickets right now</p>
          <ul className="mt-4 flex flex-1 flex-col gap-3">
            {load.length === 0 && <li className="rounded-2xl bg-white/[0.03] px-4 py-6 text-center text-sm text-muted">No open tickets. Nice work.</li>}
            {load.slice(0, 6).map((r) => (
              <li key={r.label} className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.07] text-[11px] font-bold text-soft">
                  {r.label.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">{r.label}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{r.open}{r.late > 0 && <span className="ml-1.5 text-xs font-medium text-danger">{r.late} late</span>}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-gradient-to-r from-chart-quiet to-accent" style={{ width: `${(r.open / loadMax) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {[
              { n: tickets.length, l: 'Open' },
              { n: urgent.length, l: 'Late or < 4 h', bad: urgent.length > 0 },
              { n: dueToday.length, l: 'Due today' },
            ].map((x) => (
              <Link key={x.l} to="/app/tickets" className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-2 py-3 text-center no-underline text-text hover:bg-white/[0.06]">
                <p className={`text-lg font-bold tabular-nums ${x.bad ? 'text-danger' : ''}`}>{x.n}</p>
                <p className="text-[10px] text-muted">{x.l}</p>
              </Link>
            ))}
          </div>
        </section>
        )}
      </div>

      {/* Three small cards with serif numbers. */}
      <div className="grid gap-5 md:grid-cols-3">
        <Link to="/app/tickets" className="card p-5 no-underline text-text">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm text-soft"><Chip icon={Activity} />Opened this week</p>
            <Trend value={openedChange} goodWhenUp={false} />
          </div>
          <p className="mt-3 font-display text-4xl leading-none">{thisWeek.opened}</p>
          <div className="mt-2 h-10"><Spark values={weeks.map((w) => w.opened)} /></div>
          <p className="text-[11px] text-muted">This week compared with last week</p>
        </Link>
        <Link to="/app/projects" className="card p-5 no-underline text-text">
          <p className="flex items-center gap-2 text-sm text-soft"><Chip icon={FolderKanban} />Active projects</p>
          <p className="mt-3 font-display text-4xl leading-none">{projectCount}</p>
          <div className="relative mt-6 h-1.5 rounded-full bg-white/[0.06]">
            <span className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_10px_var(--color-accent)]"
              style={{ left: `calc(${clientCount ? Math.min(100, (projectCount / clientCount) * 100) : 0}% - 6px)` }} />
          </div>
          <p className="mt-3 text-[11px] text-muted">{plural(projectCount, 'project', 'projects')} across {plural(clientCount, 'client', 'clients')}</p>
        </Link>
        <Link to="/app/pipeline" className="card p-5 no-underline text-text">
          <p className="flex items-center gap-2 text-sm text-soft"><Chip icon={Funnel} />Open deals</p>
          <p className="mt-3 font-display text-4xl leading-none">{deals.length}</p>
          <div className="mt-6 flex h-1.5 gap-1">
            {stages.map((st, i) => st.value > 0 && (
              <span key={st.label} title={`${st.label}: ${rand(st.value)}`} className={`rounded-full ${STAGE_COLOURS[i]}`} style={{ flex: st.value }} />
            ))}
            {pipelineValue === 0 && <span className="flex-1 rounded-full bg-white/[0.06]" />}
          </div>
          <p className="mt-3 text-[11px] text-muted">Worth {rand(pipelineValue)}</p>
        </Link>
      </div>

      {/* Everyone: how much leave they have left. Managers (admin / HR power) also see who's away. */}
      {canDo(profile, 'hr') ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <MyLeaveCard />
          <WhosAwayCard />
        </div>
      ) : <MyLeaveCard />}

      {isAdmin && <TeamPulse rows={pulse.rows} />}

      <div className="flex flex-wrap items-stretch gap-5">
      <section className="card min-w-0 flex-[1.7_1_480px] p-6">
        <h2 className="font-semibold">Needs you today</h2>
        {dueToday.length === 0 && (
          <p className="mt-3 text-sm text-muted">Nothing is due today.</p>
        )}
        {dueToday.map(({ t, c }) => (
          <Link key={t.id} to={`/app/tickets/${t.id}`} className="mt-3 flex items-center gap-3 border-t border-white/[0.06] pt-3 no-underline text-text">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t.title}</p>
              <p className="text-xs text-muted">{ticketRef(t.id)} · {t.client?.name}</p>
            </div>
            <span className={`text-sm ${c.tone}`}>{c.text}</span>
          </Link>
        ))}
      </section>

        <section className="card min-w-0 flex-[1_1_300px] p-6">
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

/** A small pill: how many more or fewer than last week. Green when that's good news, red when it isn't. */
function Trend({ value, goodWhenUp }: { value: number; goodWhenUp: boolean }) {
  if (value === 0) return <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-muted">Same as last week</span>
  const good = (value > 0) === goodWhenUp
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${good ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
      {value > 0 ? <TrendingUp size={12} aria-hidden="true" /> : <TrendingDown size={12} aria-hidden="true" />}
      {value > 0 ? '+' : ''}{value} vs last week
    </span>
  )
}

/** A tiny wavy line for the small cards. */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values)
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${36 - (v / max) * 30}`)
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** A thin line icon in a small dark rounded square, like the card labels in the reference. */
function Chip({ icon: Icon }: { icon: LucideIcon }) {
  return <span className="grid size-7 place-items-center rounded-lg bg-white/[0.06] text-soft"><Icon size={14} strokeWidth={1.75} aria-hidden="true" /></span>
}
