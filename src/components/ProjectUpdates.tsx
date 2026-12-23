import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { shortDate, todayISO } from '../lib/format'
import { friendlyError, type ProjectUpdate } from '../lib/projects'

/** The project's running log: notes and decisions, newest first. Team only. */
export default function ProjectUpdates({ projectId, rows, onChange }: { projectId: string; rows: ProjectUpdate[]; onChange: () => void }) {
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<ProjectUpdate['kind']>('note')
  const [error, setError] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('project_updates').insert({ project_id: projectId, body: body.trim(), kind, happened_on: todayISO() })
    if (error) return setError(friendlyError(error))
    setError(null)
    setBody('')
    onChange()
  }
  async function remove(u: ProjectUpdate) {
    if (!window.confirm('Delete this update?')) return
    const { error } = await supabase.from('project_updates').delete().eq('id', u.id)
    if (error) setError(friendlyError(error))
    else onChange()
  }

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} className="flex flex-col gap-3">
        <label className="label">What happened, or what was decided?
          <textarea className="input min-h-20 py-2" required maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Finance confirmed Paystack as the payment provider." />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <select className="input w-auto" aria-label="Kind of update" value={kind} onChange={(e) => setKind(e.target.value as ProjectUpdate['kind'])}>
            <option value="note">Note</option><option value="decision">Decision</option>
          </select>
          <button className="btn-primary" disabled={!body.trim()}>Add update</button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </form>
      {rows.length === 0 && <p className="text-sm text-muted">Nothing logged yet.</p>}
      <UpdateList rows={rows} onRemove={remove} />
    </div>
  )
}

/** The list on its own, also used on the project overview and the client page. */
export function UpdateList({ rows, onRemove }: { rows: ProjectUpdate[]; onRemove?: (u: ProjectUpdate) => void }) {
  return (
    <ol className="flex flex-col">
      {rows.map((u) => (
        <li key={u.id} className="grid grid-cols-[84px_minmax(0,1fr)] gap-3 border-t border-line py-3 first:border-t-0 first:pt-0">
          <time dateTime={u.happened_on} className="text-xs leading-5 text-muted">{shortDate(u.happened_on)}</time>
          <div className="min-w-0">
            {u.kind === 'decision' && <span className="pill mb-1 bg-accent-soft text-accent-text">Decision</span>}
            <p className="whitespace-pre-wrap text-sm text-soft">{u.body}</p>
            <p className="mt-0.5 flex gap-3 text-xs text-muted">
              {u.author?.full_name && <span>{u.author.full_name}</span>}
              {onRemove && <button className="cursor-pointer hover:text-danger" onClick={() => onRemove(u)}>Delete</button>}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
