import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { listClients } from '../../lib/clients'
import { serverApi } from '../../lib/api'
import { useAuth } from '../../auth/AuthProvider'
import type { Client, Priority, Ticket } from '../../lib/types'
import { PRIORITY_LABEL, PRIORITY_STYLE, STATUS_LABEL, STATUS_STYLE, slaClock, ticketRef, timeAgo } from '../../lib/format'
import { Clock, Search } from 'lucide-react'
import { useCampuses, withCampus } from '../../lib/campuses'
import { capital } from '../../lib/siteWord'

type Row = Ticket & { client: { name: string } | null; campus?: { name: string } | null; assignee: { full_name: string } | null; closer?: { full_name: string } | null }
type Tab = 'all' | 'action' | 'waiting' | 'escalated' | 'closed'

/** The support ticket queue for admin and staff, sorted by deadline. */
export default function Tickets() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<Row[]>([])
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[]>([])
  const [params, setParams] = useSearchParams()
  const [tab, setTabState] = useState<Tab>(params.get('view') === 'closed' ? 'closed' : 'all')
  // Keep the address in step with the tab, so "Closed tickets" in the menu and the tab are the same page.
  const setTab = (t: Tab) => { setTabState(t); setParams(t === 'closed' ? { view: 'closed' } : {}, { replace: true }) }
  useEffect(() => { setTabState(params.get('view') === 'closed' ? 'closed' : (cur) => (cur === 'closed' ? 'all' : cur)) }, [params])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [, setTick] = useState(0)
  // Solved and closed tickets are kept forever; they load on the "Closed" tab (newest first).
  const [closed, setClosed] = useState<Row[] | null>(null)
  const [closedCount, setClosedCount] = useState(0)
  const [q, setQ] = useState('')

  async function load() {
    const { data, error } = await withCampus((campus) => supabase
      .from('tickets')
      .select(`*, ${campus}client:clients(name), assignee:profiles!tickets_assignee_id_fkey(full_name)`)
      .not('status', 'in', '(resolved,closed)')
      .order('due_at', { ascending: true }))
    if (error) setError(error.message)
    setRows((data as Row[] | null) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    load()
    listClients().then(setClients)
    supabase.from('tickets').select('id', { count: 'exact', head: true }).in('status', ['resolved', 'closed'])
      .then(({ count }) => setClosedCount(count ?? 0))
    const t = setInterval(() => setTick((n) => n + 1), 60_000) // refresh the clocks every minute
    return () => clearInterval(t)
  }, [])

  // Load the closed tickets the first time someone opens the Closed tab.
  useEffect(() => {
    if (tab !== 'closed' || closed) return
    withCampus((campus) => supabase.from('tickets')
      // closer = who closed it (migration 030); older tickets fall back to the assignee.
      .select(`*, ${campus}client:clients(name), assignee:profiles!tickets_assignee_id_fkey(full_name), closer:profiles!tickets_resolved_by_fkey(full_name)`)
      .in('status', ['resolved', 'closed'])
      .order('resolved_at', { ascending: false, nullsFirst: false })
      .order('updated_at', { ascending: false })
      .limit(300))
      .then(({ data, error }) => { if (error) setError(error.message); setClosed((data as Row[] | null) ?? []) })
  }, [tab, closed])

  const withClock = rows.map((r) => ({ ...r, clock: slaClock(r.due_at, r.status) }))
  const counts = useMemo(() => {
    const c = { breach: 0, soon: 0, today: 0, later: 0, paused: 0 }
    withClock.forEach((r) => {
      if (r.clock.risk in c) c[r.clock.risk as keyof typeof c]++
    })
    return c
  }, [withClock])

  const needsAction = (r: (typeof withClock)[number]) => ['breach', 'soon', 'today'].includes(r.clock.risk)
  const term = q.trim().toLowerCase()
  const matches = (r: Row) => !term || [r.title, r.client?.name, r.assignee?.full_name, r.closer?.full_name, ticketRef(r.id)].some((x) => x?.toLowerCase().includes(term))
  const closedRows = (closed ?? []).filter(matches).map((r) => ({ ...r, clock: slaClock(r.due_at, r.status) }))
  const filtered = tab === 'closed' ? closedRows : withClock.filter(matches).filter((r) =>
    tab === 'all' ? true : tab === 'action' ? needsAction(r) : tab === 'waiting' ? r.status === 'waiting_on_client' : r.status === 'escalated',
  )
  const tabs: [Tab, string, number][] = [
    ['all', 'All open', withClock.length],
    ['action', 'Needs action', withClock.filter(needsAction).length],
    ['waiting', 'Waiting on client', withClock.filter((r) => r.status === 'waiting_on_client').length],
    ['escalated', 'Escalated', withClock.filter((r) => r.status === 'escalated').length],
    ['closed', 'Closed', closedCount],
  ]
  const atRisk = counts.breach + counts.soon

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Support tickets</h1>
          <p className="mt-1 text-sm text-muted">
            {withClock.length} open · {withClock.filter(needsAction).length} need action today · {atRisk} at deadline risk
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowNew((v) => !v)}>{showNew ? 'Close' : '+ New ticket'}</button>
      </div>

      <FreshdeskSync onSynced={load} />

      {showNew && <NewTicketForm clients={clients} onCreated={() => { setShowNew(false); load() }} />}

      <section aria-label="Deadline risk" className="card p-4">
        <p className="flex items-center gap-1.5 text-[11px] tracking-widest text-muted"><Clock size={12} strokeWidth={1.75} aria-hidden="true" />DEADLINE RISK</p>
        <p className="mt-1 font-semibold">
          {atRisk === 0 ? 'Nothing is close to its deadline' : `${atRisk} ${atRisk === 1 ? 'ticket is' : 'tickets are'} late or due within 4 hours`}
        </p>
        <div className="mt-3 mb-2.5 flex h-2 gap-1">
          {([['breach', 'var(--color-danger)'], ['soon', 'var(--color-warn)'], ['today', 'var(--color-caution)'], ['later', 'var(--color-success)'], ['paused', 'var(--color-line-2)']] as const).map(([k, c]) =>
            counts[k] > 0 ? <div key={k} className="rounded" style={{ flex: counts[k], background: c, minWidth: 12 }} /> : null,
          )}
          {withClock.length === 0 && <div className="flex-1 rounded bg-raised" />}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-soft">
          <span><span className="text-danger">●</span> Late <b>{counts.breach}</b></span>
          <span><span className="text-warn">●</span> Under 4 h <b>{counts.soon}</b></span>
          <span><span className="text-caution">●</span> Today <b>{counts.today}</b></span>
          <span><span className="text-success">●</span> Later <b>{counts.later}</b></span>
          <span><span className="text-muted">●</span> Paused <b>{counts.paused}</b></span>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {tabs.map(([k, name, n]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`h-9 cursor-pointer rounded-full px-4 text-sm transition-colors ${tab === k ? 'bg-gradient-to-b from-accent-hi to-accent font-semibold text-accent-ink' : 'text-muted hover:bg-white/[0.05] hover:text-text'}`}
              >
                {name} <span className="ml-1 rounded-full bg-black/15 px-1.5 py-0.5 text-[11px]">{n}</span>
              </button>
            ))}
          </div>
          {/* Search: title, client, person or ticket number. Works on every tab, including Closed. */}
          <label className="relative block w-full max-w-64">
            <span className="sr-only">Search tickets</span>
            <Search size={15} strokeWidth={1.75} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input className="input h-9 rounded-full pl-9 text-sm" placeholder="Search tickets" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>

        {error && <p className="p-5 text-sm text-danger">{error}</p>}
        {tab === 'closed' && <p className="px-5 pt-4 text-xs text-muted">Solved and closed tickets, newest first. Open one to read its history or change its status to reopen it.</p>}
        {loading || (tab === 'closed' && !closed) ? (
          <p className="p-5 text-sm text-muted">Loading tickets…</p>
        ) : filtered.length === 0 ? (
          <p className="p-5 text-sm text-muted">{term ? `No tickets match “${q}”.` : tab === 'closed' ? 'No closed tickets yet.' : 'No tickets here.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse">
              <thead>
                <tr>
                  <th className="th">Ticket</th><th className="th">Client</th><th className="th">Priority</th>
                  <th className="th">Status</th><th className="th">{tab === 'closed' ? 'Closed by' : 'Assignee'}</th><th className="th">{tab === 'closed' ? 'Closed' : 'Deadline'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  // The whole row opens the ticket (the title stays a real link for keyboard and new-tab use).
                  <tr key={r.id} className="cursor-pointer hover:bg-hover" onClick={() => navigate(`/app/tickets/${r.id}`)}>
                    <td className="td">
                      <Link to={`/app/tickets/${r.id}`} className="font-medium text-text no-underline hover:text-accent-text">{r.title}</Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {ticketRef(r.id)} · opened {timeAgo(r.created_at)}
                        {r.external_source === 'freshdesk' && <span className="pill ml-1.5 bg-info-soft text-info">Freshdesk</span>}
                      </p>
                    </td>
                    <td className="td text-soft">
                      {r.client?.name ?? '—'}
                      {r.campus && <p className="mt-0.5 text-xs text-muted">{r.campus.name}</p>}
                    </td>
                    <td className="td"><span className={`pill ${PRIORITY_STYLE[r.priority]}`}>{PRIORITY_LABEL[r.priority]}</span></td>
                    <td className="td"><span className={`pill gap-1.5 ${STATUS_STYLE[r.status]}`}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{STATUS_LABEL[r.status]}</span></td>
                    <td className="td text-soft">{(tab === 'closed' ? r.closer?.full_name ?? r.assignee?.full_name : r.assignee?.full_name) || <span className="text-muted">Unassigned</span>}</td>
                    {tab === 'closed'
                      ? <td className="td text-soft">{new Date(r.resolved_at ?? r.updated_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                      : <td className={`td ${r.clock.tone}`}>{r.clock.text}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function NewTicketForm({ clients, onCreated }: { clients: Pick<Client, 'id' | 'name'>[]; onCreated: () => void }) {
  const [clientId, setClientId] = useState('')
  const [campusId, setCampusId] = useState('')
  const { campuses, word } = useCampuses(clientId)
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('normal')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('tickets').insert({
      client_id: clientId,
      ...(campusId ? { campus_id: campusId } : {}), // only sent when picked, so this works before migration 032 too
      title: title.trim(),
      priority,
      description: description.trim() || null,
    })
    setBusy(false)
    if (error) setError(error.message)
    else onCreated()
  }

  if (clients.length === 0) {
    return <div className="card p-5 text-sm text-muted">Add a client first (Clients page), then you can log tickets for them.</div>
  }

  return (
    <form onSubmit={submit} className="card flex flex-wrap items-end gap-3 p-5">
      <label className="label flex-[1_1_200px]">Client
        <select className="input" required value={clientId} onChange={(e) => { setClientId(e.target.value); setCampusId('') }}>
          <option value="">Choose…</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {campuses.length > 0 && (
        <label className="label flex-[1_1_180px]">{capital(word.one)}
          <select className="input" value={campusId} onChange={(e) => setCampusId(e.target.value)}>
            <option value="">Whole client / not sure</option>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="label flex-[2_1_260px]">What's the problem?
        <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="label flex-[1_1_140px]">Priority
        <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
          <option value="urgent">Urgent (1 h)</option><option value="high">High (4 h)</option>
          <option value="normal">Normal (24 h)</option><option value="low">Low (3 days)</option>
        </select>
      </label>
      <label className="label basis-full">Details (optional)
        <textarea className="input h-20 py-2" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {error && <p className="basis-full text-sm text-danger">{error}</p>}
      <button className="btn-primary" disabled={busy}>Create ticket</button>
    </form>
  )
}

/**
 * Admins: copy tickets from Freshdesk (worker/freshdesk.ts). New changes arrive by themselves through
 * the Freshdesk webhook; this is for the first import, or to catch up if the webhook missed something.
 * The server copies 25 tickets per call, so we keep calling until it says it's done.
 */
function FreshdeskSync({ onSynced }: { onSynced: () => void }) {
  const { profile } = useAuth()
  const [connected, setConnected] = useState(false)
  const [range, setRange] = useState('7')
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (profile?.role !== 'admin') return
    serverApi<{ freshdesk_connected?: boolean }>('cms/status').then((s) => setConnected(Boolean(s.freshdesk_connected))).catch(() => {})
  }, [profile?.role])

  if (profile?.role !== 'admin' || !connected) return null

  async function run() {
    setRunning(true); setFailed(false)
    const since = range === 'all' ? undefined : new Date(Date.now() - Number(range) * 86_400_000).toISOString()
    let next: { since?: string; page: number } | null = { since, page: 1 }
    let total = 0
    try {
      while (next) {
        try {
          const out: { saved: number; done: boolean; next: { since: string; page: number } | null } = await serverApi('freshdesk/sync', next)
          total += out.saved
          setStatus(`Copied ${total} ticket${total === 1 ? '' : 's'}…`)
          next = out.done ? null : out.next
        } catch (e) {
          // Freshdesk limits how many requests we make per minute: wait as long as it asks, then carry on.
          const wait = (e as { retryAfter?: number }).retryAfter
          if (!wait) throw e
          setStatus(`Copied ${total} so far. Freshdesk asked us to pause for ${wait} seconds…`)
          await new Promise((r) => setTimeout(r, wait * 1000))
        }
      }
      setStatus(`Done. ${total} ticket${total === 1 ? '' : 's'} copied or updated.`)
      onSynced()
    } catch (e) {
      setFailed(true)
      setStatus(`Stopped after ${total} tickets: ${(e as Error).message}`)
    }
    setRunning(false)
  }

  return (
    <section aria-label="Freshdesk" className="card flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="font-semibold">Freshdesk</p>
        <p className="text-sm text-muted">New tickets and replies arrive by themselves. Use this for the first copy, or to catch up.</p>
      </div>
      <select aria-label="How far back" className="input w-auto" value={range} disabled={running} onChange={(e) => setRange(e.target.value)}>
        <option value="7">Last 7 days</option>
        <option value="90">Last 90 days</option>
        <option value="all">Everything</option>
      </select>
      <button className="btn-primary" disabled={running} onClick={run}>{running ? 'Syncing…' : 'Sync from Freshdesk'}</button>
      {status && <p role="status" className={`basis-full text-sm ${failed ? 'text-danger' : 'text-soft'}`}>{status}</p>}
      <FreshdeskChannels />
    </section>
  )
}

interface Channels {
  only: string | null
  problem: string | null
  groups: { id: number; name: string; picked: boolean }[]
  mailboxes: { id: number; name: string; email: string; picked: boolean }[]
}

/**
 * Shows which Freshdesk groups and mailboxes exist, and which ones come into Work Hub
 * (the Cloudflare secret FRESHDESK_ONLY, e.g. "Technical Department"). Handy for checking the exact name.
 */
function FreshdeskChannels() {
  const [data, setData] = useState<Channels | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function check() {
    setBusy(true); setError(null)
    try { setData(await serverApi<Channels>('freshdesk/channels')) } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }

  const row = (key: string, name: string, picked: boolean, extra?: string) => (
    <li key={key} className="flex items-center justify-between gap-3 py-1">
      <span>{name}{extra && <span className="text-muted"> · {extra}</span>}</span>
      {picked
        ? <span className="pill bg-success-soft text-success">Comes into Work Hub</span>
        : <span className="text-xs text-muted">Stays in Freshdesk</span>}
    </li>
  )

  return (
    <div className="basis-full border-t border-line pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-[1_1_260px] text-sm text-soft">
          {data
            ? (data.only ? <>Only copying: <span className="font-medium text-text">{data.only}</span></> : 'Copying every Freshdesk ticket (no FRESHDESK_ONLY set).')
            : 'Which Freshdesk groups come into Work Hub?'}
        </p>
        <button className="btn-ghost" disabled={busy} onClick={check}>{busy ? 'Checking…' : data ? 'Check again' : 'Check groups'}</button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {data?.problem && <p className="mt-2 text-sm text-danger">{data.problem}</p>}
      {data && (
        <div className="mt-2 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-eyebrow">Groups</p>
            <ul>{data.groups.length ? data.groups.map((g) => row(`g${g.id}`, g.name, g.picked)) : <li className="text-muted">None</li>}</ul>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-eyebrow">Mailboxes</p>
            <ul>{data.mailboxes.length ? data.mailboxes.map((m) => row(`m${m.id}`, m.name, m.picked, m.email)) : <li className="text-muted">None</li>}</ul>
          </div>
        </div>
      )}
    </div>
  )
}
