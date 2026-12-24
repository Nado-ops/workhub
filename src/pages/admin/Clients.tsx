import { Link, useNavigate } from 'react-router-dom'
import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Client } from '../../lib/types'
import { rand, shortDate } from '../../lib/format'
import CampusTag from '../../components/CampusTag'
import { inView, NOT_LINKED, type Campus, type CampusView } from '../../lib/campuses'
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
  const [showArchived, setShowArchived] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null) // the client whose Remove box is open
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'

  async function load() {
    // tickets(count) / projects(count): Supabase counts them for us; the filters below keep only open tickets and active projects
    const { data, error } = await supabase.from('clients').select('*, tickets(count), projects(count)')
      .not('tickets.status', 'in', '(resolved,closed)').eq('projects.status', 'active').order('name')
    if (error) setError(error.message)
    setRows((data as Row[] | null) ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const archivedCount = rows.filter((c) => c.archived_at).length
  const shown = rows.filter((c) => Boolean(c.archived_at) === showArchived && c.name.toLowerCase().includes(q.trim().toLowerCase()))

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
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line p-4">
          <input className="input max-w-sm" type="search" aria-label="Find a client" placeholder="Find a client" value={q} onChange={(e) => setQ(e.target.value)} />
          {(archivedCount > 0 || showArchived) && (
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-soft">
              <input type="checkbox" className="size-4 accent-accent" checked={showArchived} onChange={(e) => { setShowArchived(e.target.checked); setRemoving(null) }} />
              Show archived ({archivedCount})
            </label>
          )}
        </div>
        {loading ? <p className="p-5 text-sm text-muted">Loading clients…</p> : shown.length === 0 ? (
          <p className="p-5 text-sm text-muted">{showArchived && !q ? 'No archived clients.' : rows.length ? 'No client with that name.' : 'No clients yet. Add your first one.'}</p>
        ) : (
          <table className="w-full border-collapse">
            <thead><tr>
              <th className="th">Client</th><th className="th hidden md:table-cell">Plan</th><th className="th hidden md:table-cell">Monthly</th>
              <th className="th">Active projects</th><th className="th">Open tickets</th>
              {isAdmin && <th className="th"><span className="sr-only">Remove</span></th>}
            </tr></thead>
            <tbody>
              {shown.map((c) => (
                <Fragment key={c.id}>
                <tr onClick={() => navigate(`/app/clients/${c.id}`)} className="cursor-pointer hover:bg-hover">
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
                  {isAdmin && (
                    <td className="td text-right">
                      <button className="min-h-9 cursor-pointer text-sm text-muted hover:text-danger" aria-expanded={removing === c.id}
                        aria-label={`${c.archived_at ? 'Bring back or delete' : 'Remove'} ${c.name}`}
                        onClick={(e) => { e.stopPropagation(); setRemoving(removing === c.id ? null : c.id) }}>
                        {c.archived_at ? 'Bring back or delete' : 'Remove'}
                      </button>
                    </td>
                  )}
                </tr>
                {removing === c.id && (
                  <tr><td colSpan={6} className="border-b border-line p-4">
                    <RemoveClient client={c} startOpen onCancel={() => setRemoving(null)} onDone={() => { setRemoving(null); load() }} />
                  </td></tr>
                )}
                </Fragment>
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
              Staff won’t see this client or anything linked to it: tickets, projects, contacts, places, tasks. Leave it off for clients the team works on.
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

export interface Person { id: string; full_name: string; job_title: string | null; email: string | null; phone: string | null; is_primary: boolean; campus_id?: string | null }

/** The people at this client (contacts table, migration 007). Deals that are won bring their people here. */
export function ClientPeople({ clientId, campuses, view, onChange }: { clientId: string; campuses: Campus[]; view: CampusView; onChange: () => void }) {
  const [all, setPeople] = useState<Person[]>([])
  const people = all.filter((p) => inView(view, p.campus_id))
  const campusId = campuses.length > 0 && view && view !== NOT_LINKED ? view : null // new people join the campus you're looking at
  const [name, setName] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('contacts').select('*')
      .eq('client_id', clientId).order('is_primary', { ascending: false }).order('full_name')
    if (error) setError(error.message)
    setPeople((data as Person[] | null) ?? [])
  }
  useEffect(() => { load() }, [clientId])

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('contacts').insert({
      client_id: clientId, full_name: name.trim(), job_title: jobTitle.trim() || null, ...(campusId ? { campus_id: campusId } : {}), email: email.trim() || null, phone: phone.trim() || null, is_primary: all.length === 0,
    })
    if (error) return setError(error.message)
    setName(''); setJobTitle(''); setEmail(''); setPhone('')
    load(); onChange()
  }
  async function remove(id: string) {
    const { error } = await supabase.from('contacts').delete().eq('id', id)
    if (error) setError(error.message)
    else { load(); onChange() }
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
              {[c.job_title, c.email, c.phone].filter(Boolean).join(', ') || 'No contact details yet'}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-3">
            <CampusTag kind="person" id={c.id} name={c.full_name} value={c.campus_id} campuses={campuses} onDone={() => { load(); onChange() }} />
            <button className="min-h-9 cursor-pointer text-xs text-muted hover:text-danger" onClick={() => remove(c.id)} aria-label={`Remove ${c.full_name}`}>Remove</button>
          </span>
        </div>
      ))}
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <input className="input flex-[1_1_140px]" aria-label="Name" placeholder="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input flex-[1_1_140px]" aria-label="Role" placeholder="Role, e.g. Principal" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
        <input className="input flex-[1_1_160px]" aria-label="Email" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input flex-[1_1_120px]" aria-label="Phone" placeholder="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="btn-ghost h-11">Add</button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}

/**
 * Admin only: remove a client, one of two ways.
 *   Archive: off the lists, everything kept, can be brought back (migration 037).
 *   Delete for good: the database also deletes their tickets, projects, campuses and contacts, so we show what
 *   will go and ask the admin to type the name. Quotes and invoices block it on purpose (money records are kept).
 */
export function RemoveClient({ client, startOpen = false, onCancel, onDone }: { client: Client; startOpen?: boolean; onCancel?: () => void; onDone: () => void }) {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [open, setOpen] = useState(startOpen)
  const [counts, setCounts] = useState<{ tickets: number; projects: number; documents: number } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canArchive = 'archived_at' in client // the column is only there once migration 037 has been run

  useEffect(() => {
    if (!open || !isAdmin) return
    const count = async (table: string) => {
      const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', client.id)
      if (error) throw new Error(error.message)
      return count ?? 0
    }
    Promise.all([count('tickets'), count('projects'), count('documents')])
      .then(([tickets, projects, documents]) => setCounts({ tickets, projects, documents }))
      .catch((e: Error) => setError(`Couldn’t check what’s linked to this client: ${e.message}`))
  }, [open, isAdmin, client.id])

  if (!isAdmin) return null

  async function archive(on: boolean) {
    setBusy(true); setError(null)
    const { error } = await supabase.from('clients').update({ archived_at: on ? new Date().toISOString() : null }).eq('id', client.id)
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }

  async function remove() {
    setBusy(true); setError(null)
    const { error } = await supabase.from('clients').delete().eq('id', client.id)
    setBusy(false)
    if (!error) return onDone()
    // 23503 = something still points at this client that isn't allowed to be deleted with it (quotes/invoices)
    setError(error.code === '23503'
      ? `${client.name} has quotes or invoices, so it can't be deleted. Those money records are kept on purpose.`
      : error.message)
  }

  if (!open) {
    return (
      <div className="border-t border-line pt-4">
        <button className="cursor-pointer text-sm text-muted hover:text-danger" onClick={() => setOpen(true)}>{client.archived_at ? 'Bring back or delete this client' : 'Remove this client'}</button>
      </div>
    )
  }

  // Capitals and extra spaces don't matter, so a pasted name or a phone keyboard's capital still counts
  const tidy = (name: string) => name.normalize('NFKC').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()
  const matches = tidy(typed) === tidy(client.name)

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-raised p-4 text-sm">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col items-start gap-2.5">
          <p className="font-semibold">{client.archived_at ? 'Bring back' : 'Archive'} {client.name}</p>
          {client.archived_at
            ? <p className="text-soft">Archived {shortDate(client.archived_at)}. Bringing them back puts them and their projects on the lists again.</p>
            : <p className="text-soft">Takes them and their projects off the lists. Everything is kept and you can bring them back. Their logins keep working until you remove access on Team &amp; settings.</p>}
          {canArchive
            ? <button className="btn-primary" disabled={busy} onClick={() => archive(!client.archived_at)}>{client.archived_at ? 'Bring back' : 'Archive'}</button>
            : <p className="text-warn">Archiving switches on once migration 037 has been run in the Supabase SQL Editor.</p>}
        </div>

        <div className="flex flex-col items-start gap-2.5">
          <p className="font-semibold">Delete {client.name} for good</p>
          {!counts ? <p className="text-muted">Checking what’s linked…</p> : counts.documents > 0 ? (
            <p className="text-soft">They have {counts.documents} {counts.documents === 1 ? 'quote or invoice' : 'quotes or invoices'} on record, so they can’t be deleted. Money records are kept on purpose.</p>
          ) : (
            <>
              <p className="text-soft">
                This can’t be undone.{' '}
                {counts.tickets + counts.projects > 0
                  ? <>It also deletes <b>{plural(counts.tickets, 'ticket')}</b> and <b>{plural(counts.projects, 'project')}</b>, plus their places (campuses, shops, branches) and people.</>
                  : <>No tickets or projects are linked to them.</>}
                {' '}Logins at this company stay, but are no longer linked to a company.
              </p>
              <label className="label w-full max-w-sm"><span>To confirm, type <b className="text-text">{client.name}</b></span>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
              </label>
              <button className="btn h-11 bg-danger px-4 font-semibold text-on-solid disabled:opacity-50" disabled={busy || !matches} onClick={remove}>
                Delete for good
              </button>
              {typed.trim() && !matches && <p role="status" className="text-warn">That doesn’t match the full name yet: {client.name}</p>}
            </>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <button className="btn-ghost self-start" onClick={() => { setOpen(false); setTyped(''); onCancel?.() }}>Cancel</button>
    </div>
  )
}
