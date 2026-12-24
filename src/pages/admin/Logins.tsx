import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { listClients } from '../../lib/clients'
import { useAuth } from '../../auth/AuthProvider'
import { useTeam } from '../../lib/team'
import { timeAgo } from '../../lib/format'
import { Lock } from 'lucide-react'

// Passwords live encrypted in Supabase Vault (migration 016). The browser never reads them
// from a table: it calls credential_reveal(), which checks access and logs every view.

export interface Login {
  id: string
  client_id: string | null
  campus_id?: string | null // migration 038
  label: string
  kind: string
  url: string | null
  updated_at: string
  client: { name: string } | null
}
interface Secret { username: string; password: string; notes: string }
interface Grant { user_id: string; expires_at: string }
interface View { id: string; label: string; viewed_at: string; person: { full_name: string } | null }

const KINDS = ['Website', 'Email', 'Wi-Fi', 'Server', 'Software', 'Remote', 'Other']
const HIDE_AFTER_MS = 30_000 // shown passwords hide themselves again after 30 seconds

/** Today at 23:59 local time: the default end of a staff member's access. */
function endOfToday() {
  const d = new Date()
  d.setHours(23, 59, 0, 0)
  return d
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })

/** The logins vault: client logins in one place. Admins see everything; staff only while unlocked. */
export default function Logins() {
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const isAdmin = profile?.role === 'admin'
  const [rows, setRows] = useState<Login[]>([])
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [until, setUntil] = useState<string | null>(null) // when my access ends ('infinity' for admins)
  const [clientFilter, setClientFilter] = useState(params.get('client') ?? '') // a client's page links here with ?client=<id>
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Login | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const [logins, access] = await Promise.all([
      supabase.from('credentials').select('id, client_id, label, kind, url, updated_at, client:clients(name)').order('label'),
      supabase.rpc('my_vault_until'),
    ])
    if (logins.error) setError(logins.error.message)
    setRows((logins.data as Login[] | null) ?? [])
    setUntil((access.data as string | null) ?? null)
  }
  useEffect(() => {
    load()
    listClients().then(setClients)
  }, [])

  // my_vault_until() only returns a time while access is still valid, so "has a value" = unlocked.
  const open = !!until
  const needle = q.trim().toLowerCase()
  const shown = rows.filter((r) =>
    (!clientFilter || (clientFilter === 'own' ? !r.client_id : r.client_id === clientFilter)) &&
    (!needle || `${r.label} ${r.kind} ${r.url ?? ''} ${r.client?.name ?? ''}`.toLowerCase().includes(needle)))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Logins vault</h1>
          <p className="mt-1 text-sm text-muted">Client logins in one safe place. Passwords are encrypted, and every time one is shown it’s logged.</p>
        </div>
        {open && (
          <button className="btn-primary" onClick={() => setEditing(editing === 'new' ? null : 'new')}>
            {editing === 'new' ? 'Close' : '+ Add login'}
          </button>
        )}
      </div>

      {!isAdmin && (
        <p className={`rounded-xl p-3 text-sm ${open ? 'bg-success-soft text-success' : 'bg-warn-soft text-warn'}`}>
          {open ? `Passwords are unlocked for you until ${clock(until!)}.` : 'Passwords are locked. Ask an admin to give you access for today.'}
        </p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      {isAdmin && <StaffAccess />}

      {editing && (
        <LoginEditor
          key={editing === 'new' ? 'new' : editing.id}
          login={editing === 'new' ? null : editing}
          clients={clients}
          onSaved={() => { load(); setEditing(null) }}
          onClose={() => setEditing(null)}
        />
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <input className="input flex-[2_1_220px]" type="search" placeholder="Search logins" aria-label="Search logins" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input flex-[1_1_180px]" aria-label="Client" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
            <option value="">All clients</option>
            <option value="own">Our own logins</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {shown.length === 0 && <p className="p-5 text-sm text-muted">{rows.length ? 'No logins match.' : 'No logins saved yet.'}</p>}
        {shown.map((r) => (
          <LoginRow key={r.id} login={r} open={open} isAdmin={isAdmin}
            onEdit={() => setEditing(r)} onDeleted={load} />
        ))}
      </section>

      {isAdmin && <RecentViews />}
    </div>
  )
}

/** One login. "Show" asks the database for the secret (only works while unlocked). */
export function LoginRow({ login, open, isAdmin, onEdit, onDeleted }: {
  login: Login; open: boolean; isAdmin: boolean; onEdit: () => void; onDeleted: () => void
}) {
  const [secret, setSecret] = useState<Secret | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  // Hide the secret again after a while so it isn't left on screen.
  useEffect(() => {
    if (!secret) return
    const t = setTimeout(() => setSecret(null), HIDE_AFTER_MS)
    return () => clearTimeout(t)
  }, [secret])

  async function reveal() {
    setMsg(null)
    const { data, error } = await supabase.rpc('credential_reveal', { p_id: login.id })
    if (error) setMsg(error.message)
    else setSecret(data as Secret)
  }
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setMsg(`${what} copied.`) } catch { setMsg('Could not copy. Select it instead.') }
  }
  async function remove() {
    if (!confirm(`Delete the login “${login.label}”? This can’t be undone.`)) return
    const { error } = await supabase.rpc('credential_delete', { p_id: login.id })
    if (error) setMsg(error.message)
    else onDeleted()
  }

  return (
    <div className="flex flex-col gap-3 border-b border-line p-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-[1_1_240px]">
          <p className="font-medium">{login.label} <span className="pill ml-1 bg-raised text-soft">{login.kind}</span></p>
          <p className="truncate text-xs text-muted">
            {login.client?.name ?? 'Our own'}
            {login.url && <> · <a href={login.url} target="_blank" rel="noopener noreferrer">{login.url}</a></>}
          </p>
        </div>
        <div className="flex gap-2">
          {secret
            ? <button className="btn-ghost h-9" onClick={() => setSecret(null)}>Hide</button>
            : <button className="btn-ghost h-9" disabled={!open} onClick={reveal} title={open ? '' : 'Locked'}>{open ? 'Show' : <><Lock size={13} strokeWidth={1.75} aria-hidden="true" />Locked</>}</button>}
          {open && <button className="btn-ghost h-9" onClick={onEdit}>Edit</button>}
          {isAdmin && <button className="btn-ghost h-9 text-danger" onClick={remove}>Delete</button>}
        </div>
      </div>

      {secret && (
        <div className="grid gap-2 rounded-xl bg-raised p-3 text-sm sm:grid-cols-2">
          <SecretField label="Username" value={secret.username} onCopy={() => copy(secret.username, 'Username')} />
          <SecretField label="Password" value={secret.password} mono onCopy={() => copy(secret.password, 'Password')} />
          {secret.notes && <p className="sm:col-span-2 whitespace-pre-wrap text-soft"><span className="text-xs text-muted">Notes: </span>{secret.notes}</p>}
          <p className="sm:col-span-2 text-xs text-muted">Hides again in 30 seconds.</p>
        </div>
      )}
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  )
}

function SecretField({ label, value, mono, onCopy }: { label: string; value: string; mono?: boolean; onCopy: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-panel px-3 py-2">
      <div className="min-w-0">
        <p className="text-[11px] text-muted">{label}</p>
        <p className={`truncate ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
      </div>
      {value && <button className="btn-ghost h-8 shrink-0 px-3 text-xs" onClick={onCopy}>Copy</button>}
    </div>
  )
}

/** Add or change a login. Leaving the password empty when editing keeps the old one. */
function LoginEditor({ login, clients, onSaved, onClose }: {
  login: Login | null; clients: { id: string; name: string }[]; onSaved: () => void; onClose: () => void
}) {
  const [f, setF] = useState({
    client_id: login?.client_id ?? '', label: login?.label ?? '', kind: login?.kind ?? 'Website', url: login?.url ?? '',
    username: '', password: '', notes: '',
  })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }))

  // When editing, load the current username and notes so they can be changed (this counts as a view).
  useEffect(() => {
    if (!login) return
    supabase.rpc('credential_reveal', { p_id: login.id }).then(({ data }) => {
      const s = data as Secret | null
      if (s) setF((cur) => ({ ...cur, username: s.username ?? '', notes: s.notes ?? '' }))
    })
  }, [login])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc('credential_save', {
      p_id: login?.id ?? null,
      p_client: f.client_id || null,
      p_project: null,
      p_label: f.label,
      p_kind: f.kind,
      p_url: f.url,
      p_username: f.username,
      p_password: login && !f.password ? null : f.password, // empty on edit = keep the old password
      p_notes: f.notes,
    })
    setBusy(false)
    if (error) { setMsg(error.message); return }
    onSaved()
  }

  return (
    <section className="card flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{login ? `Edit ${login.label}` : 'New login'}</h2>
        <button className="btn-ghost h-9" onClick={onClose}>Close</button>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" autoComplete="off">
        <label className="label flex-[1_1_200px]">Client
          <select className="input" value={f.client_id} onChange={(e) => set('client_id', e.target.value)}>
            <option value="">Our own</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="label flex-[2_1_220px]">Name
          <input className="input" required value={f.label} onChange={(e) => set('label', e.target.value)} placeholder="WordPress admin" />
        </label>
        <label className="label flex-[1_1_140px]">Type
          <select className="input" value={f.kind} onChange={(e) => set('kind', e.target.value)}>
            {KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label className="label flex-[2_1_260px]">Where to log in (website)
          <input className="input" type="url" value={f.url} onChange={(e) => set('url', e.target.value)} placeholder="https://example.co.za/wp-admin" />
        </label>
        <label className="label flex-[1_1_200px]">Username
          <input className="input" value={f.username} onChange={(e) => set('username', e.target.value)} autoComplete="off" />
        </label>
        <label className="label flex-[1_1_200px]">Password
          <input className="input" type="password" value={f.password} onChange={(e) => set('password', e.target.value)}
            autoComplete="new-password" placeholder={login ? 'Leave empty to keep it' : ''} />
        </label>
        <label className="label basis-full">Notes (also encrypted)
          <textarea className="input min-h-20 py-2" value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="2-step code goes to Sipho's phone" />
        </label>
        <button className="btn-primary" disabled={busy}>{login ? 'Save changes' : 'Save login'}</button>
        {msg && <span className="text-sm text-danger">{msg}</span>}
      </form>
    </section>
  )
}

/** Admin: switch password access on for a staff member until tonight, or lock it again. */
function StaffAccess() {
  const team = useTeam()
  const staff = team.filter((t) => t.role === 'staff')
  const [grants, setGrants] = useState<Grant[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  async function load() {
    const { data } = await supabase.from('vault_access').select('user_id, expires_at')
      .is('revoked_at', null).gt('expires_at', new Date().toISOString())
    setGrants((data as Grant[] | null) ?? [])
  }
  useEffect(() => { load() }, [])

  async function allow(userId: string) {
    setMsg(null)
    const { error } = await supabase.rpc('vault_grant', { p_user: userId, p_until: endOfToday().toISOString() })
    if (error) setMsg(error.message)
    load()
  }
  async function lock(userId: string) {
    setMsg(null)
    const { error } = await supabase.rpc('vault_revoke', { p_user: userId })
    if (error) setMsg(error.message)
    load()
  }

  return (
    <section className="card p-5">
      <h2 className="font-semibold">Staff access to passwords</h2>
      <p className="mt-0.5 text-xs text-muted">Staff can see which logins exist, but not the passwords. Unlock someone for today; it locks itself at 23:59, or lock it now.</p>
      {staff.length === 0 && <p className="mt-3 text-sm text-muted">No staff yet.</p>}
      {staff.map((s) => {
        const g = grants.find((x) => x.user_id === s.id)
        return (
          <div key={s.id} className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
            <p className="min-w-0 flex-[1_1_200px] text-sm font-medium">{s.full_name || s.email}</p>
            {g
              ? <span className="pill bg-success-soft text-success">Unlocked until {clock(g.expires_at)}</span>
              : <span className="pill bg-raised text-muted">Locked</span>}
            {g
              ? <button className="btn-ghost h-9" onClick={() => lock(s.id)}>Lock now</button>
              : <button className="btn-primary h-9" onClick={() => allow(s.id)}>Allow for today</button>}
          </div>
        )
      })}
      {msg && <p className="mt-2 text-sm text-danger">{msg}</p>}
    </section>
  )
}

/** Admin: who looked at which password, most recent first. */
function RecentViews() {
  const [views, setViews] = useState<View[]>([])
  useEffect(() => {
    supabase.from('credential_views').select('id, label, viewed_at, person:profiles(full_name)')
      .order('viewed_at', { ascending: false }).limit(15)
      .then(({ data }) => setViews((data as View[] | null) ?? []))
  }, [])
  return (
    <section className="card p-5">
      <h2 className="font-semibold">Recently viewed</h2>
      {views.length === 0 && <p className="mt-2 text-sm text-muted">No passwords viewed yet.</p>}
      {views.map((v) => (
        <p key={v.id} className="mt-2 flex justify-between gap-3 border-t border-line pt-2 text-sm">
          <span><b className="font-medium">{v.person?.full_name ?? 'Someone'}</b> viewed {v.label}</span>
          <span className="shrink-0 text-xs text-muted">{timeAgo(v.viewed_at)}</span>
        </p>
      ))}
    </section>
  )
}
