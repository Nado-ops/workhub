import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth, useCan } from '../../auth/AuthProvider'
import Tabs from '../../components/Tabs'
import { ACCEPT, openFile, uploadFile } from '../../lib/files'
import { personName, useTeam } from '../../lib/team'
import { rand, shortDate, timeAgo } from '../../lib/format'
import type { Client } from '../../lib/types'

/**
 * Requests (team only, migration 026):
 *  • Buy something — purchase requisitions. Staff send; admins and the Finance power approve,
 *    then mark them ordered and received.
 *  • Ask for help — internal requests. Saved as tasks with kind 'request', so they also show in Tasks.
 */
type Tab = 'buy' | 'help'

export default function Requests() {
  const [tab, setTab] = useState<Tab>('buy')
  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <h1 className="text-2xl font-semibold">Requests</h1>
        <p className="mt-1 text-sm text-muted">Ask to buy something, or ask the team for help. You’ll get a notification when it’s answered.</p>
      </div>
      <section className="card overflow-hidden">
        <Tabs value={tab} onChange={setTab} tabs={[{ key: 'buy', label: 'Buy something' }, { key: 'help', label: 'Ask for help' }]} />
        <div className="p-5">{tab === 'buy' ? <Requisitions /> : <HelpRequests />}</div>
      </section>
    </div>
  )
}

/* =====================================================================
   Purchase requisitions
   ===================================================================== */
type ReqStatus = 'waiting' | 'approved' | 'declined' | 'ordered' | 'received' | 'cancelled'
interface Requisition {
  id: string; number: string; requested_by: string; title: string; reason: string | null; supplier: string | null
  client_id: string | null; needed_by: string | null; quote_path: string | null; status: ReqStatus
  decision_note: string | null; created_at: string
  person: { full_name: string | null; email: string | null } | null
  client: { name: string } | null
  lines: { description: string; qty: number; unit_price: number; position: number }[]
}
const REQ_TEXT: Record<ReqStatus, string> = { waiting: 'Waiting', approved: 'Approved', declined: 'Declined', ordered: 'Ordered', received: 'Received', cancelled: 'Cancelled' }
const REQ_TONE: Record<ReqStatus, string> = {
  waiting: 'bg-warn-soft text-warn', approved: 'bg-info-soft text-info', ordered: 'bg-info-soft text-info',
  received: 'bg-success-soft text-success', declined: 'bg-raised text-muted', cancelled: 'bg-raised text-muted',
}
const total = (r: Requisition) => r.lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0)

function Requisitions() {
  const { profile } = useAuth()
  const can = useCan()
  const approver = can('finance')
  const [view, setView] = useState<'mine' | 'all'>(approver ? 'all' : 'mine')
  const [rows, setRows] = useState<Requisition[]>([])
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  async function load() {
    if (!profile) return
    let q = supabase.from('requisitions')
      .select('*, person:profiles!requisitions_requested_by_fkey(full_name, email), client:clients(name), lines:requisition_lines(description, qty, unit_price, position)')
      .order('created_at', { ascending: false }).limit(200)
    if (view === 'mine') q = q.eq('requested_by', profile.id)
    const { data, error } = await q
    if (error) setError(error.message)
    // Waiting ones first, so approvers see what needs them
    const list = ((data as Requisition[] | null) ?? []).map((r) => ({ ...r, lines: [...r.lines].sort((a, b) => a.position - b.position) }))
    setRows(list.sort((a, b) => Number(b.status === 'waiting') - Number(a.status === 'waiting')))
  }
  useEffect(() => { load() }, [profile?.id, view])

  async function setStatus(r: Requisition, status: ReqStatus, note?: string) {
    setError(null)
    const { error } = await supabase.from('requisitions').update(note === undefined ? { status } : { status, decision_note: note || null }).eq('id', r.id)
    if (error) setError(error.message)
    else load()
  }

  const waiting = rows.filter((r) => r.status === 'waiting')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {approver ? (
          <div role="tablist" className="flex gap-1.5">
            <button role="tab" aria-selected={view === 'all'} className={`h-9 cursor-pointer rounded-lg border px-3 text-sm ${view === 'all' ? 'border-line-2 bg-raised font-semibold' : 'border-transparent text-muted'}`} onClick={() => setView('all')}>
              Everyone’s{view === 'all' && waiting.length > 0 ? ` · ${waiting.length} to approve` : ''}
            </button>
            <button role="tab" aria-selected={view === 'mine'} className={`h-9 cursor-pointer rounded-lg border px-3 text-sm ${view === 'mine' ? 'border-line-2 bg-raised font-semibold' : 'border-transparent text-muted'}`} onClick={() => setView('mine')}>Mine</button>
          </div>
        ) : <h2 className="font-semibold">My requisitions</h2>}
        <button className="btn-primary" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : '+ New requisition'}</button>
      </div>

      {showForm && <RequisitionForm onSent={() => { setShowForm(false); load() }} />}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {rows.length === 0 && <p className="text-sm text-muted">No requisitions yet.</p>}

      {rows.map((r) => (
        <RequisitionRow key={r.id} r={r} approver={approver} mine={r.requested_by === profile?.id} onStatus={setStatus} />
      ))}
    </div>
  )
}

function RequisitionRow({ r, approver, mine, onStatus }: {
  r: Requisition; approver: boolean; mine: boolean; onStatus: (r: Requisition, s: ReqStatus, note?: string) => void
}) {
  const [note, setNote] = useState('')
  const [declining, setDeclining] = useState(false)
  return (
    <article className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-[1_1_260px]">
          <p className="font-medium">{r.title}</p>
          <p className="text-xs text-muted">
            {r.number} · {personName(r.person)} · {timeAgo(r.created_at)}
            {r.needed_by && ` · needed by ${shortDate(r.needed_by)}`}
            {r.client && ` · for ${r.client.name}`}
          </p>
        </div>
        <b className="text-sm">{rand(total(r))}</b>
        <span className={`pill ${REQ_TONE[r.status]}`}>{REQ_TEXT[r.status]}</span>
      </div>

      <ul className="mt-2 text-sm text-soft">
        {r.lines.map((l, i) => <li key={i}>{Number(l.qty)} × {l.description} @ {rand(Number(l.unit_price))}</li>)}
      </ul>
      {(r.reason || r.supplier || r.quote_path) && (
        <p className="mt-1 text-xs text-muted">
          {r.reason && <>Why: {r.reason}. </>}
          {r.supplier && <>Supplier: {r.supplier}. </>}
          {r.quote_path && <button className="cursor-pointer text-accent-text" onClick={() => openFile('receipts', r.quote_path!)}>Open quote</button>}
        </p>
      )}
      {r.decision_note && <p className="mt-1 text-sm">Note: {r.decision_note}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {mine && r.status === 'waiting' && (
          <button className="btn-ghost h-8 px-3 text-xs" onClick={() => onStatus(r, 'cancelled')}>Cancel</button>
        )}
        {approver && r.status === 'waiting' && !declining && (
          <>
            <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setDeclining(true)}>Decline</button>
            <button className="btn-primary h-8 px-3 text-xs" onClick={() => onStatus(r, 'approved', '')}>Approve</button>
          </>
        )}
        {approver && declining && (
          <>
            <input aria-label="Why it was declined" className="input h-8 min-w-0 flex-[1_1_200px] text-sm" placeholder="Why? (the person will see this)" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setDeclining(false)}>Back</button>
            <button className="btn-primary h-8 px-3 text-xs" onClick={() => onStatus(r, 'declined', note.trim())}>Decline</button>
          </>
        )}
        {approver && r.status === 'approved' && <button className="btn-ghost h-8 px-3 text-xs text-accent-text" onClick={() => onStatus(r, 'ordered')}>Mark ordered</button>}
        {approver && r.status === 'ordered' && <button className="btn-ghost h-8 px-3 text-xs text-accent-text" onClick={() => onStatus(r, 'received')}>Mark received</button>}
      </div>
    </article>
  )
}

interface Line { key: number; description: string; qty: string; unit_price: string }

function RequisitionForm({ onSent }: { onSent: () => void }) {
  const { profile } = useAuth()
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[]>([])
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [supplier, setSupplier] = useState('')
  const [clientId, setClientId] = useState('')
  const [neededBy, setNeededBy] = useState('')
  const [quote, setQuote] = useState<File | null>(null)
  const [lines, setLines] = useState<Line[]>([{ key: 1, description: '', qty: '1', unit_price: '' }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? []))
  }, [])

  const num = (s: string) => Number(s.replace(',', '.'))
  const sum = lines.reduce((s, l) => s + (num(l.qty) || 0) * (num(l.unit_price) || 0), 0)
  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const items = lines.filter((l) => l.description.trim())
    if (items.length === 0) { setError('Add at least one item.'); return }
    if (items.some((l) => !(num(l.qty) > 0) || Number.isNaN(num(l.unit_price || '0')))) { setError('Check the quantities and prices.'); return }
    setBusy(true); setError(null)
    let quote_path: string | null = null
    try {
      // The quote goes in your own private folder; only you and approvers can open it.
      if (quote && profile) quote_path = await uploadFile('receipts', profile.id, quote)
    } catch (err) { setBusy(false); setError((err as Error).message); return }
    const { error } = await supabase.rpc('submit_requisition', {
      p_title: title, p_reason: reason, p_supplier: supplier, p_vendor: null, p_client: clientId || null, p_project: null,
      p_needed_by: neededBy || null, p_quote_path: quote_path,
      p_lines: items.map((l) => ({ description: l.description.trim(), qty: num(l.qty), unit_price: num(l.unit_price || '0') })),
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    onSent()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h3 className="font-semibold">New requisition</h3>
      <label className="label">What do you need?<input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Replacement laptop for the front desk" /></label>
      <label className="label">Why do we need it?<textarea className="input h-auto py-2" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></label>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Items <span className="font-normal text-muted">(estimated prices incl. VAT)</span></p>
        {lines.map((l) => (
          <div key={l.key} className="flex flex-wrap gap-2">
            <input aria-label="Item" className="input min-w-0 flex-[3_1_200px]" placeholder="Item" value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} />
            <input aria-label="Quantity" className="input w-20 flex-none" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
            <input aria-label="Price each (R)" className="input w-32 flex-none" inputMode="decimal" placeholder="Price each" value={l.unit_price} onChange={(e) => setLine(l.key, { unit_price: e.target.value })} />
            {lines.length > 1 && <button type="button" className="btn-ghost h-10 px-3 text-xs" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>Remove</button>}
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" className="btn-ghost h-8 px-3 text-xs" onClick={() => setLines((ls) => [...ls, { key: Date.now(), description: '', qty: '1', unit_price: '' }])}>+ Add item</button>
          <p className="text-sm">Estimated total: <b>{rand(sum)}</b></p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="label flex-[1_1_180px]">Supplier (if you know)<input className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Takealot" /></label>
        <label className="label flex-[1_1_150px]">Needed by<input className="input" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} /></label>
        <label className="label flex-[1_1_180px]">For a client?
          <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">No, for us</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <label className="btn h-10 w-fit cursor-pointer border border-dashed border-line-2 font-normal text-soft">
        {quote ? `Quote: ${quote.name}` : '+ Add supplier quote (photo or PDF)'}
        <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => setQuote(e.target.files?.[0] ?? null)} />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary self-end" disabled={busy}>{busy ? 'Sending…' : 'Send for approval'}</button>
    </form>
  )
}

/* =====================================================================
   Internal help requests (tasks with kind = 'request')
   ===================================================================== */
type TaskStatus = 'todo' | 'doing' | 'done'
interface HelpRequest {
  id: string; title: string; description: string | null; category: string | null; priority: 'normal' | 'high'
  status: TaskStatus; response: string | null; assignee_id: string | null; created_by: string | null; created_at: string
  asker: { full_name: string | null; email: string | null } | null
  assignee: { full_name: string | null; email: string | null } | null
}
const CATEGORIES = ['IT & access', 'Equipment', 'HR & admin', 'Client work', 'Other']
const HELP_TEXT: Record<TaskStatus, string> = { todo: 'New', doing: 'Being handled', done: 'Done' }
const HELP_TONE: Record<TaskStatus, string> = { todo: 'bg-warn-soft text-warn', doing: 'bg-info-soft text-info', done: 'bg-success-soft text-success' }

function HelpRequests() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const team = useTeam()
  const [rows, setRows] = useState<HelpRequest[]>([])
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  async function load() {
    if (!profile) return
    // You see what you asked and what was given to you; admins also see requests nobody picked up.
    let q = supabase.from('tasks')
      .select('id, title, description, category, priority, status, response, assignee_id, created_by, created_at, asker:profiles!tasks_created_by_fkey(full_name, email), assignee:profiles!tasks_assignee_id_fkey(full_name, email)')
      .eq('kind', 'request').order('created_at', { ascending: false }).limit(200)
    q = isAdmin
      ? q.or(`created_by.eq.${profile.id},assignee_id.eq.${profile.id},assignee_id.is.null`)
      : q.or(`created_by.eq.${profile.id},assignee_id.eq.${profile.id}`)
    const { data, error } = await q
    if (error) setError(error.message)
    setRows((data as HelpRequest[] | null) ?? [])
  }
  useEffect(() => { load() }, [profile?.id])

  async function update(r: HelpRequest, patch: Partial<Pick<HelpRequest, 'status' | 'response' | 'assignee_id'>>) {
    setError(null)
    const { error } = await supabase.from('tasks').update(patch).eq('id', r.id)
    if (error) setError(error.message)
    else load()
  }

  const forMe = rows.filter((r) => r.assignee_id === profile?.id || (isAdmin && !r.assignee_id))
  const mine = rows.filter((r) => r.created_by === profile?.id)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Need access, equipment, a fix or a hand with something? Ask here.</p>
        <button className="btn-primary" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : '+ New request'}</button>
      </div>
      {showForm && <HelpForm team={team.filter((p) => p.id !== profile?.id)} onSent={() => { setShowForm(false); load() }} />}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {forMe.length > 0 && (
        <div>
          <h3 className="font-semibold">For you to handle</h3>
          {forMe.map((r) => <HelpRow key={r.id} r={r} handler meId={profile?.id} onUpdate={update} />)}
        </div>
      )}
      <div>
        <h3 className="font-semibold">What you asked for</h3>
        {mine.length === 0 && <p className="mt-2 text-sm text-muted">Nothing yet.</p>}
        {mine.map((r) => <HelpRow key={r.id} r={r} handler={false} meId={profile?.id} onUpdate={update} />)}
      </div>
    </div>
  )
}

function HelpRow({ r, handler, meId, onUpdate }: {
  r: HelpRequest; handler: boolean; meId?: string
  onUpdate: (r: HelpRequest, patch: Partial<Pick<HelpRequest, 'status' | 'response' | 'assignee_id'>>) => void
}) {
  const [answer, setAnswer] = useState(r.response ?? '')
  return (
    <article className="mt-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-[1_1_260px]">
          <p className="font-medium">{r.title} {r.priority === 'high' && <span className="pill ml-1 bg-danger-soft text-danger">Urgent</span>}</p>
          <p className="text-xs text-muted">
            {r.category ?? 'Other'} · from {personName(r.asker)} · {timeAgo(r.created_at)} · {r.assignee ? `with ${personName(r.assignee)}` : 'not picked up yet'}
          </p>
        </div>
        <span className={`pill ${HELP_TONE[r.status]}`}>{HELP_TEXT[r.status]}</span>
      </div>
      {r.description && <p className="mt-2 whitespace-pre-line text-sm text-soft">{r.description}</p>}
      {!handler && r.response && <p className="mt-2 rounded-lg bg-raised p-3 text-sm"><b>Answer:</b> {r.response}</p>}

      {handler && (
        <div className="mt-3 flex flex-col gap-2">
          <textarea aria-label="Answer" rows={2} className="input h-auto py-2" placeholder="Answer (the person who asked will see this)" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="flex flex-wrap justify-end gap-2">
            {!r.assignee_id && meId && <button className="btn-ghost h-8 px-3 text-xs" onClick={() => onUpdate(r, { assignee_id: meId, status: 'doing' })}>I’ll handle it</button>}
            {answer.trim() !== (r.response ?? '') && <button className="btn-ghost h-8 px-3 text-xs" onClick={() => onUpdate(r, { response: answer.trim() || null })}>Save answer</button>}
            {r.status === 'todo' && r.assignee_id && <button className="btn-ghost h-8 px-3 text-xs" onClick={() => onUpdate(r, { status: 'doing' })}>Start</button>}
            {r.status !== 'done' && <button className="btn-primary h-8 px-3 text-xs" onClick={() => onUpdate(r, { status: 'done', response: answer.trim() || r.response })}>Mark done</button>}
            {r.status === 'done' && <button className="btn-ghost h-8 px-3 text-xs" onClick={() => onUpdate(r, { status: 'doing' })}>Reopen</button>}
          </div>
        </div>
      )}
    </article>
  )
}

function HelpForm({ team, onSent }: { team: { id: string; full_name: string; email: string | null }[]; onSent: () => void }) {
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [urgent, setUrgent] = useState(false)
  const [assignee, setAssignee] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.from('tasks').insert({
      kind: 'request', title: title.trim(), description: details.trim() || null, category,
      priority: urgent ? 'high' : 'normal', assignee_id: assignee || null,
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    onSent()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <h3 className="font-semibold">New request</h3>
      <label className="label">What do you need?<input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Access to the Acme Google Drive" /></label>
      <label className="label">Details<textarea className="input h-auto py-2" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
      <div className="flex flex-wrap gap-3">
        <label className="label flex-[1_1_160px]">Type
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="label flex-[1_1_200px]">Who should handle it?
          <select className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Admin (whoever’s free)</option>
            {team.map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> It’s urgent</label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary self-end" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
    </form>
  )
}
