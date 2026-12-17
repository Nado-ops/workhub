import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'

interface Option { value: string; label: string }

/**
 * Admin only (shown in the side menu). "View as" lets you see Work Hub exactly as someone else does:
 * plain staff, staff with a custom role, or a portal user at one client company (migration 029).
 * The database answers as that person, so private clients, finance pages etc. disappear just like
 * they would for them. It switches itself off after an hour, or with "Back to admin" in the banner.
 */
export default function ViewAsPicker() {
  const { startViewAs } = useAuth()
  const [open, setOpen] = useState(false)
  const [roles, setRoles] = useState<Option[]>([])
  const [clients, setClients] = useState<Option[]>([])
  const [choice, setChoice] = useState('staff')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    supabase.from('roles').select('id, name').order('name').then(({ data }) => {
      setRoles(((data as { id: string; name: string }[] | null) ?? []).map((r) => ({ value: 'role:' + r.id, label: `Staff · ${r.name}` })))
    })
    supabase.from('clients').select('id, name, is_private').order('name').then(({ data }) => {
      setClients(((data as { id: string; name: string; is_private?: boolean }[] | null) ?? []).map((c) => ({
        value: 'client:' + c.id,
        label: c.is_private ? `${c.name} (private)` : c.name,
      })))
    })
  }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    // The choice is "staff", "role:<id>" or "client:<id>".
    const [kind, id] = choice.split(':')
    const message = kind === 'client'
      ? await startViewAs('client', { clientId: id })
      : await startViewAs('staff', { roleId: kind === 'role' ? id : null })
    // On success the page reloads; we only get here if something went wrong.
    setBusy(false)
    setError(message)
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 block text-xs text-accent-text hover:underline cursor-pointer">
        View as…
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
      <label className="label text-xs">See Work Hub as
        <select className="input h-10 text-sm" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="staff">Staff (no extra role)</option>
          {roles.length > 0 && <optgroup label="Staff with a custom role">{roles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
          {clients.length > 0 && <optgroup label="A client's portal">{clients.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
        </select>
      </label>
      <p className="text-xs text-muted">For up to an hour. A banner at the top takes you back.</p>
      <div className="flex gap-2">
        <button className="btn-primary h-9 flex-1 px-3 text-sm" disabled={busy}>{busy ? 'Switching…' : 'View'}</button>
        <button type="button" className="btn-ghost h-9 px-3 text-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </form>
  )
}
