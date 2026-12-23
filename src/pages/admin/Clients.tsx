import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Client } from '../../lib/types'
import { rand } from '../../lib/format'
import { useAuth } from '../../auth/AuthProvider'
import { Lock } from 'lucide-react'

type Row = Client & { tickets: { count: number }[]; projects: { count: number }[] }

/** All clients. Click one to open its own page with everything about them (ClientPage). */
export default function Clients() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [q, setQ] = useState('')

  async function load() {
    // tickets(count) / projects(count): Supabase counts them for us; the filters below keep only open tickets and active projects
    const { data, error } = await supabase.from('clients').select('*, tickets(count), projects(count)')
      .not('tickets.status', 'in', '(resolved,closed)').eq('projects.status', 'active').order('name')
    if (error) setError(error.message)
    setRows((data as Row[] | null) ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const shown = rows.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Clients</h1>
          <p className="mt-1 text-sm text-muted">Open a client to see everything about them in one place.</p>
        </div>
        <button className="btn-primary" onClick={() => setShowNew((v) => !v)}>{showNew ? 'Close' : '+ Add client'}</button>
      </div>

      {showNew && <ClientForm onSaved={() => { setShowNew(false); load() }} />}
      {error && <p className="text-sm text-danger">{error}</p>}

      <section aria-label="Client list" className="card overflow-hidden">
        <div className="border-b border-line p-4">
          <input className="input max-w-sm" type="search" aria-label="Find a client" placeholder="Find a client" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {loading ? <p className="p-5 text-sm text-muted">Loading clients…</p> : shown.length === 0 ? (
          <p className="p-5 text-sm text-muted">{rows.length ? 'No client with that name.' : 'No clients yet. Add your first one.'}</p>
        ) : (
          <table className="w-full border-collapse">
            <thead><tr>
              <th className="th">Client</th><th className="th hidden md:table-cell">Plan</th><th className="th hidden md:table-cell">Monthly</th>
              <th className="th">Active projects</th><th className="th">Open tickets</th>
            </tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/app/clients/${c.id}`)} className="cursor-pointer hover:bg-hover">
                  <td className="td font-medium">
                    <Link to={`/app/clients/${c.id}`} className="text-text no-underline hover:text-accent-text" onClick={(e) => e.stopPropagation()}>{c.name}</Link>
                    {c.is_private && (
                      <span className="pill ml-2 text-muted" title="Private: only you can see this client">
                        <Lock size={12} strokeWidth={1.75} aria-hidden="true" className="mr-1 inline" />Private
                      </span>
                    )}
                  </td>
                  <td className="td hidden text-soft md:table-cell">{c.plan || 'None'}</td>
                  <td className="td hidden text-soft md:table-cell">{c.monthly_fee ? rand(Number(c.monthly_fee)) : 'None'}</td>
                  <td className="td tabular-nums">{c.projects?.[0]?.count ?? 0}</td>
                  <td className="td tabular-nums">{c.tickets?.[0]?.count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

export function ClientForm({ client, onSaved }: { client?: Client; onSaved: () => void }) {
  const [name, setName] = useState(client?.name ?? '')
  const [plan, setPlan] = useState(client?.plan ?? '')
  const [fee, setFee] = useState(String(client?.monthly_fee ?? ''))
  const [hours, setHours] = useState(String(client?.support_hours_per_month ?? ''))
  const [notes, setNotes] = useState(client?.notes ?? '')
  const [billing, setBilling] = useState(client?.billing_details ?? '')
  const [isPrivate, setIsPrivate] = useState(Boolean(client?.is_private))
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const row = {
      name: name.trim(),
      plan: plan.trim() || null,
      monthly_fee: Number(fee) || 0,
      support_hours_per_month: Number(hours) || 0,
      notes: notes.trim() || null,
      billing_details: billing.trim() || null,
      // Only sent when it changes, so saving works before migration 034 is run (and staff never send it)
      ...(isPrivate !== Boolean(client?.is_private) ? { is_private: isPrivate } : {}),
    }
    const { error } = client
      ? await supabase.from('clients').update(row).eq('id', client.id)
      : await supabase.from('clients').insert(row)
    setBusy(false)
    setMsg(error ? error.message : 'Saved.')
    if (!error) onSaved()
  }

  return (
    <form onSubmit={submit} className={`flex flex-wrap items-end gap-3 ${client ? '' : 'card p-5'}`}>
      {client && <h2 className="basis-full text-lg font-semibold">Client details</h2>}
      <label className="label flex-[2_1_200px]">Company name
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="label flex-[1_1_140px]">Plan
        <input className="input" placeholder="Care plan, Nova SIS…" value={plan} onChange={(e) => setPlan(e.target.value)} />
      </label>
      <label className="label flex-[1_1_120px]">Monthly fee (R)
        <input className="input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
      </label>
      <label className="label flex-[1_1_120px]">Support hours / month
        <input className="input" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
      </label>
      <label className="label basis-full">Billing details (printed on invoices)
        <textarea className="input h-16 py-2" value={billing} onChange={(e) => setBilling(e.target.value)} placeholder={'Address\nVAT number'} />
      </label>
      <label className="label basis-full">Internal notes
        <textarea className="input h-20 py-2" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {isAdmin && (
        <label className="flex basis-full items-start gap-2.5 text-sm text-soft">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
          <span>
            <span className="font-medium text-text">Private (only me)</span>
            <span className="block text-xs text-muted">
              Staff won’t see this client or anything linked to it: tickets, projects, contacts, campuses, tasks. Leave it off for clients the team works on.
            </span>
          </span>
        </label>
      )}
      <button className="btn-primary" disabled={busy}>{client ? 'Save changes' : 'Add client'}</button>
      {msg && <span className="text-sm text-muted">{msg}</span>}
      {client && (
        <p className="basis-full text-xs text-muted">
          To give someone from {client.name} a login: invite them on Team &amp; settings and link them to this company.
        </p>
      )}
    </form>
  )
}

interface Person { id: string; full_name: string; job_title: string | null; email: string | null; phone: string | null; is_primary: boolean }

/** The people at this client (contacts table, migration 007). Deals that are won bring their people here. */
export function ClientPeople({ clientId }: { clientId: string }) {
  const [people, setPeople] = useState<Person[]>([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('contacts').select('id, full_name, job_title, email, phone, is_primary')
      .eq('client_id', clientId).order('is_primary', { ascending: false }).order('full_name')
    if (error) setError(error.message)
    setPeople((data as Person[] | null) ?? [])
  }
  useEffect(() => { load() }, [clientId])

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('contacts').insert({
      client_id: clientId, full_name: name.trim(), email: email.trim() || null, phone: phone.trim() || null, is_primary: people.length === 0,
    })
    if (error) return setError(error.message)
    setName(''); setEmail(''); setPhone('')
    load()
  }
  async function remove(id: string) {
    const { error } = await supabase.from('contacts').delete().eq('id', id)
    if (error) setError(error.message)
    else load()
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">People</h3>
      {people.length === 0 && <p className="text-sm text-muted">No people saved yet.</p>}
      {people.map((c) => (
        <div key={c.id} className="flex items-start justify-between gap-2 text-sm">
          <div>
            <p className="font-medium">{c.full_name} {c.is_primary && <span className="pill ml-1 text-accent-text">Main</span>}</p>
            <p className="text-xs text-muted">
              {[c.job_title, c.email, c.phone].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
          <button className="text-xs text-muted hover:text-danger" onClick={() => remove(c.id)} aria-label={`Remove ${c.full_name}`}>Remove</button>
        </div>
      ))}
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <input className="input flex-[1_1_140px]" aria-label="Name" placeholder="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input flex-[1_1_160px]" aria-label="Email" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input flex-[1_1_120px]" aria-label="Phone" placeholder="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="btn-ghost h-11">Add</button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}

/**
 * Admin only: delete a client for good (e.g. one added by mistake).
 * The database also deletes their tickets, projects, campuses and contacts with them, so we show
 * what will go and ask the admin to type the client's name. Quotes and invoices block it on purpose
 * (money records are kept).
 */
export function DeleteClient({ client, onDeleted }: { client: Client; onDeleted: () => void }) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [counts, setCounts] = useState<{ tickets: number; projects: number; documents: number } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (profile?.role !== 'admin') return null

  async function start() {
    setOpen(true); setError(null); setTyped('')
    const count = async (table: string) => {
      const { count } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', client.id)
      return count ?? 0
    }
    const [tickets, projects, documents] = await Promise.all([count('tickets'), count('projects'), count('documents')])
    setCounts({ tickets, projects, documents })
  }

  async function remove() {
    setBusy(true); setError(null)
    const { error } = await supabase.from('clients').delete().eq('id', client.id)
    setBusy(false)
    if (!error) return onDeleted()
    // 23503 = something still points at this client that isn't allowed to be deleted with it (quotes/invoices)
    setError(error.code === '23503'
      ? `${client.name} has quotes or invoices, so it can't be deleted. Those money records are kept on purpose.`
      : error.message)
  }

  if (!open) {
    return (
      <div className="border-t border-line pt-4">
        <button className="text-sm text-muted hover:text-danger" onClick={start}>Delete this client…</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4">
      <p className="text-sm font-semibold">Delete {client.name}?</p>
      {!counts ? <p className="text-sm text-muted">Checking what’s linked…</p> : counts.documents > 0 ? (
        <p className="text-sm">
          {client.name} has {counts.documents} quote{counts.documents === 1 ? '' : 's'} or invoice{counts.documents === 1 ? '' : 's'}, so it can’t be deleted.
          Money records are kept on purpose.
        </p>
      ) : (
        <>
          <p className="text-sm">
            This can’t be undone.{' '}
            {counts.tickets + counts.projects > 0
              ? <>It also deletes <b>{counts.tickets} ticket{counts.tickets === 1 ? '' : 's'}</b> and <b>{counts.projects} project{counts.projects === 1 ? '' : 's'}</b>, plus their campuses and people.</>
              : <>Nothing else is linked to it yet.</>}
            {' '}Logins at this company stay, but are no longer linked to a company.
          </p>
          <label className="label">Type the client’s name to confirm
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={client.name} />
          </label>
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        {counts && counts.documents === 0 && (
          <button className="btn h-11 bg-danger px-4 font-semibold text-on-solid disabled:opacity-50" disabled={busy || typed.trim() !== client.name.trim()} onClick={remove}>
            {busy ? 'Deleting…' : 'Delete client'}
          </button>
        )}
        <button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  )
}
