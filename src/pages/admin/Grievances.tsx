import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight, CircleCheck, Lock, MessageSquareText, Paperclip, ShoppingCart, TrendingUp, Undo2, type LucideIcon,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { canDo, useAuth } from '../../auth/AuthProvider'
import { openFile, uploadFile } from '../../lib/files'
import { timeAgo } from '../../lib/format'
import Tabs from '../../components/Tabs'

/**
 * Grievances (team only, migration 029).
 * A team member logs a formal grievance; it goes through three levels:
 *   1 = line manager / supervisor, 2 = senior manager, 3 = HR / director.
 * The employee sees only their own. Admins and staff with the HR power see and handle all.
 * Every change goes through database functions (grievance_reply / _escalate / _withdraw / _respond).
 */

type Category = 'conditions' | 'tools' | 'treatment' | 'pay' | 'safety' | 'other'
type Status = 'open' | 'in_discussion' | 'resolved' | 'withdrawn'

interface Grievance {
  id: string
  ref: number
  user_id: string
  category: Category
  subject: string
  details: string
  file_path: string | null
  wants_meeting: boolean
  level: number
  status: Status
  created_at: string
  updated_at: string
  person: { full_name: string | null } | null
}
interface Update {
  id: string
  grievance_id: string
  kind: 'response' | 'reply' | 'escalated' | 'resolved' | 'withdrawn'
  level: number
  body: string | null
  created_at: string
  author: { full_name: string | null } | null
}

const CATEGORIES: { key: Category; label: string }[] = [
  { key: 'conditions', label: 'Working conditions' },
  { key: 'tools', label: 'Tools & equipment I need' },
  { key: 'treatment', label: 'Treatment by a colleague or manager' },
  { key: 'pay', label: 'Pay or benefits' },
  { key: 'safety', label: 'Health & safety' },
  { key: 'other', label: 'Other' },
]
const catLabel = (c: Category) => CATEGORIES.find((x) => x.key === c)?.label ?? c

const LEVELS = ['Line manager or supervisor', 'Senior manager', 'HR or director']
const levelLabel = (n: number) => `Level ${n}: ${LEVELS[n - 1]}`

const STATUS: Record<Status, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-warn-soft text-warn' },
  in_discussion: { label: 'In discussion', cls: 'bg-info-soft text-info' },
  resolved: { label: 'Resolved', cls: 'bg-success-soft text-success' },
  withdrawn: { label: 'Withdrawn', cls: 'bg-white/[0.06] text-muted' },
}

const UPDATE_LABEL: Record<Update['kind'], { label: string; icon: LucideIcon }> = {
  response: { label: 'Response', icon: MessageSquareText },
  reply: { label: 'Reply', icon: MessageSquareText },
  escalated: { label: 'Moved up a level', icon: TrendingUp },
  resolved: { label: 'Outcome', icon: CircleCheck },
  withdrawn: { label: 'Withdrawn', icon: Undo2 },
}

const ref = (n: number) => `GRV-${String(n).padStart(4, '0')}`
const SELECT = '*, person:profiles!grievances_user_id_fkey(full_name)'

export default function Grievances() {
  const { profile } = useAuth()
  const handler = canDo(profile, 'hr') // admins and staff with the HR power
  const [view, setView] = useState<'mine' | 'all'>(handler ? 'all' : 'mine')
  const [list, setList] = useState<Grievance[]>([])
  const [updates, setUpdates] = useState<Record<string, Update[]>>({})
  const [filter, setFilter] = useState<'active' | Status | 'all'>('active')
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!profile) return
    let q = supabase.from('grievances').select(SELECT).order('updated_at', { ascending: false })
    if (view === 'mine') q = q.eq('user_id', profile.id)
    const { data, error: e } = await q
    if (e) { setError(e.message); return }
    const rows = (data as Grievance[] | null) ?? []
    setList(rows)
    if (rows.length) {
      const { data: u } = await supabase.from('grievance_updates')
        .select('*, author:profiles!grievance_updates_author_id_fkey(full_name)')
        .in('grievance_id', rows.map((r) => r.id)).order('created_at')
      const map: Record<string, Update[]> = {}
      ;((u as Update[] | null) ?? []).forEach((x) => { (map[x.grievance_id] ??= []).push(x) })
      setUpdates(map)
    }
  }, [profile, view])
  useEffect(() => { load() }, [load])

  const shown = list.filter((g) =>
    filter === 'all' ? true : filter === 'active' ? g.status === 'open' || g.status === 'in_discussion' : g.status === filter)
  const activeCount = list.filter((g) => g.status === 'open' || g.status === 'in_discussion').length

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-[11px] font-bold tracking-[0.14em] text-eyebrow uppercase">HR & people</p>
          <h1 className="mt-2">Grievances</h1>
          <p className="mt-2 text-sm text-muted">
            Raise a formal concern about your work, safely. Grievances are confidential: only you, the admins and HR can
            see yours. It starts with your line manager and can move up two more levels if it isn’t sorted out.
          </p>
        </div>
      </div>

      {/* The three levels, so everyone knows how it works */}
      <ol className="grid gap-3 md:grid-cols-3">
        {LEVELS.map((l, i) => (
          <li key={l} className="card flex items-center gap-3 p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] font-display text-xl text-accent-text">{i + 1}</span>
            <span>
              <span className="block text-sm font-semibold">Level {i + 1}</span>
              <span className="block text-xs text-muted">{l}</span>
            </span>
          </li>
        ))}
      </ol>

      <LogForm onLogged={() => { setView('mine'); load() }} />

      <section className="card overflow-hidden p-0">
        {handler && (
          <Tabs value={view} onChange={(k) => { setView(k); setOpenId(null) }}
            tabs={[{ key: 'all', label: 'All grievances' }, { key: 'mine', label: 'Mine' }]} />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <h2 className="font-semibold">{view === 'all' ? 'All grievances' : 'My grievances'}</h2>
          <label className="label flex-row items-center gap-2">
            Show
            <select className="input h-9 w-auto" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="active">Open and in discussion ({activeCount})</option>
              <option value="resolved">Resolved</option>
              <option value="withdrawn">Withdrawn</option>
              <option value="all">Everything</option>
            </select>
          </label>
        </div>
        {error && <p role="alert" className="px-5 pt-3 text-sm text-danger">{error}</p>}
        <ul className="mt-3">
          {shown.length === 0 && <li className="px-5 pb-6 pt-2 text-sm text-muted">Nothing here.</li>}
          {shown.map((g) => (
            <li key={g.id} className="border-t border-white/[0.06]">
              <button type="button" onClick={() => setOpenId(openId === g.id ? null : g.id)} aria-expanded={openId === g.id}
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left hover:bg-white/[0.03]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{g.subject}</span>
                  <span className="block text-xs text-muted">
                    {ref(g.ref)} · {catLabel(g.category)}{view === 'all' ? ` · ${g.person?.full_name || 'Someone'}` : ''} · updated {timeAgo(g.updated_at)}
                  </span>
                </span>
                <span className="pill bg-white/[0.06] text-soft">Level {g.level}</span>
                <span className={`pill ${STATUS[g.status].cls}`}>{STATUS[g.status].label}</span>
              </button>
              {openId === g.id && (
                <Detail g={g} updates={updates[g.id] ?? []} mine={g.user_id === profile?.id} handler={handler} onChanged={load} />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/** "Log a grievance": category, subject, details, optional file, meeting tick. */
function LogForm({ onLogged }: { onLogged: () => void }) {
  const { profile } = useAuth()
  const [category, setCategory] = useState<Category>('conditions')
  const [subject, setSubject] = useState('')
  const [details, setDetails] = useState('')
  const [meeting, setMeeting] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!profile) return
    setBusy(true); setMsg(null)
    try {
      // The file goes in the person's own private HR folder.
      const file_path = file ? await uploadFile('hr-docs', `${profile.id}/grievances`, file) : null
      const { error } = await supabase.from('grievances').insert({
        category, subject: subject.trim(), details: details.trim(), wants_meeting: meeting, file_path,
      })
      if (error) throw new Error(error.message)
      setSubject(''); setDetails(''); setMeeting(false); setFile(null)
      setMsg({ ok: true, text: 'Logged. Your line manager and HR have been told, and you’ll get a notification when they respond.' })
      onLogged()
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Something went wrong. Try again.' })
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-6">
      <div>
        <h2 className="font-semibold">Log a grievance</h2>
        <p className="text-xs text-muted">Say what happened, when, and what you’d like to happen. Keep it factual.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="label">What is it about?
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <label className="label">Subject
          <input className="input" required minLength={3} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)}
            placeholder={category === 'tools' ? 'No laptop for client site visits' : 'A short summary'} />
        </label>
      </div>

      {/* Tools: usually a purchase request sorts it faster than a grievance. */}
      {category === 'tools' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent/25 bg-accent-soft/60 p-4 text-sm">
          <ShoppingCart size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-accent-text" />
          <p className="min-w-0 flex-1 text-soft">
            Need something to do your job, like a laptop, a tool or software? A purchase request gets it approved and
            ordered. Log a grievance here if you’ve already asked and nothing happened.
          </p>
          <Link to="/app/requests" className="btn-ghost h-9 px-4 text-xs no-underline">Request an item<ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" /></Link>
        </div>
      )}

      <label className="label">Details
        <textarea className="input min-h-32 py-3" required minLength={3} maxLength={5000} value={details} onChange={(e) => setDetails(e.target.value)}
          placeholder="What happened, when, who was involved, and what outcome you’d like." />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-soft">
          <input type="checkbox" checked={meeting} onChange={(e) => setMeeting(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          I’d like a meeting to discuss it
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-soft">
          <Paperclip size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>{file ? file.name : 'Attach a photo or PDF (optional)'}</span>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? 'Logging…' : 'Log grievance'}</button>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted"><Lock size={13} strokeWidth={1.75} aria-hidden="true" />Confidential: only you, admins and HR can see it</span>
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
    </form>
  )
}

/** One grievance opened up: the details, the timeline, and what you can do next. */
function Detail({ g, updates, mine, handler, onChanged }: { g: Grievance; updates: Update[]; mine: boolean; handler: boolean; onChanged: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const closed = g.status === 'withdrawn' || (g.status === 'resolved' && g.level >= 3)

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true); setError(null)
    const { error: e } = await supabase.rpc(fn, args)
    setBusy(false)
    if (e) { setError(e.message); return }
    setText(''); onChanged()
  }

  return (
    <div className="flex flex-col gap-4 bg-white/[0.02] px-5 pb-5 pt-1">
      <div className="rounded-2xl border border-white/[0.07] p-4">
        <p className="text-xs text-muted">{levelLabel(g.level)} · logged {timeAgo(g.created_at)}{g.wants_meeting ? ' · asked for a meeting' : ''}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{g.details}</p>
        {g.file_path && (
          <button type="button" onClick={() => openFile('hr-docs', g.file_path!)} className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-sm text-accent-text">
            <Paperclip size={14} strokeWidth={1.75} aria-hidden="true" />Open the attachment
          </button>
        )}
      </div>

      {/* Timeline */}
      {updates.length > 0 && (
        <ol className="flex flex-col gap-3">
          {updates.map((u) => {
            const t = UPDATE_LABEL[u.kind]
            return (
              <li key={u.id} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-accent-text"><t.icon size={15} strokeWidth={1.75} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">{t.label} · level {u.level} · {u.author?.full_name || 'Someone'} · {timeAgo(u.created_at)}</p>
                  {u.body && <p className="mt-0.5 whitespace-pre-wrap text-sm">{u.body}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {!closed && (mine || handler) && (
        <div className="flex flex-col gap-3">
          <textarea className="input min-h-24 py-3" value={text} onChange={(e) => setText(e.target.value)}
            aria-label={handler && !mine ? 'Your response or outcome' : 'Your reply or reason'}
            placeholder={handler && !mine ? 'Your response, or the outcome and what was agreed' : 'Add more information, or say why you’re not happy with the outcome'} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {handler && !mine && g.status !== 'resolved' && <>
              <button type="button" className="btn-ghost h-9 px-4 text-xs" disabled={busy} onClick={() => run('grievance_respond', { p_id: g.id, p_body: text, p_action: 'discuss' })}>Send response</button>
              <button type="button" className="btn-primary h-9 px-4 text-xs" disabled={busy} onClick={() => run('grievance_respond', { p_id: g.id, p_body: text, p_action: 'resolve' })}>Record outcome and resolve</button>
              {g.level < 3 && <button type="button" className="btn-ghost h-9 px-4 text-xs" disabled={busy} onClick={() => run('grievance_respond', { p_id: g.id, p_body: text, p_action: 'escalate' })}>Move to level {g.level + 1}</button>}
            </>}
            {mine && <>
              {g.status !== 'resolved' && <button type="button" className="btn-ghost h-9 px-4 text-xs" disabled={busy} onClick={() => run('grievance_reply', { p_id: g.id, p_body: text })}>Send reply</button>}
              {g.level < 3 && <button type="button" className="btn-ghost h-9 px-4 text-xs" disabled={busy} onClick={() => run('grievance_escalate', { p_id: g.id, p_reason: text })}>Not sorted: take it to level {g.level + 1}</button>}
              {g.status !== 'resolved' && <button type="button" className="btn-ghost h-9 px-4 text-xs text-muted" disabled={busy} onClick={() => run('grievance_withdraw', { p_id: g.id, p_reason: text })}>Withdraw</button>}
            </>}
          </div>
        </div>
      )}
    </div>
  )
}
