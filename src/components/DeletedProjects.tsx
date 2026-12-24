import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { shortDate } from '../lib/format'
import { binProject, listDeletedProjects, purgeProject, restoreProject, type DeletedProject } from '../lib/deletedProjects'

const reason = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

/** Admins: projects that were deleted. Bring one back, or delete it for good. Shows nothing when the list is empty. */
export default function DeletedProjects() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [rows, setRows] = useState<DeletedProject[]>([])
  const [open, setOpen] = useState(false)
  const load = () => listDeletedProjects().then(setRows)
  useEffect(() => { if (isAdmin) load() }, [isAdmin])

  if (!isAdmin || rows.length === 0) return null
  return (
    <section aria-label="Deleted projects" className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Deleted projects <span className="text-sm font-normal text-muted">({rows.length})</span></h2>
        <button className="btn-ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <>
          <p className="mt-1 text-sm text-muted">They stay here until you decide. Bringing one back returns everything in it.</p>
          <ul className="mt-3 divide-y divide-line">{rows.map((p) => <Row key={p.id} project={p} onGone={load} />)}</ul>
        </>
      )}
    </section>
  )
}

function Row({ project: p, onGone }: { project: DeletedProject; onGone: () => void }) {
  const navigate = useNavigate()
  const [sure, setSure] = useState(false) // the "delete for good" question is open
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const plain = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase() // capitals and extra spaces don't matter

  async function run(action: () => Promise<void>, after: () => void) {
    setBusy(true); setError(null)
    try { await action(); after() } catch (e) { setError(reason(e)); setBusy(false) }
  }

  return (
    <li className="flex flex-col gap-3 py-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{p.name}</p>
          <p className="text-xs text-muted">{p.client ?? 'Internal'}. Deleted {shortDate(p.deleted_at)}{p.deleted_by ? ` by ${p.deleted_by}` : ''}</p>
        </div>
        <button className="btn-primary h-9" disabled={busy} aria-label={`Bring back ${p.name}`}
          onClick={() => run(() => restoreProject(p.id), () => navigate(`/app/projects/${p.id}`))}>Bring back</button>
        <button className="btn-ghost h-9" disabled={busy} aria-label={`Delete ${p.name} for good`} onClick={() => setSure(!sure)}>{sure ? 'Cancel' : 'Delete for good'}</button>
      </div>
      {sure && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => purgeProject(p.id), onGone) }}>
          <p className="basis-full text-sm text-soft">This wipes its checklist, work done, files, links and updates. It can’t be undone.</p>
          <label className="label flex-[1_1_240px]">Type {p.name} to confirm
            <input className="input" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} />
          </label>
          <button className="btn-ghost text-danger" disabled={busy || plain(typed) !== plain(p.name)}>{busy ? 'Deleting…' : 'Yes, delete for good'}</button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </li>
  )
}

/** On a project's Details tab: moves it to Deleted projects after one question. */
export function DeleteProject({ id }: { id: string }) {
  const navigate = useNavigate()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setBusy(true); setError(null)
    try { await binProject(id); navigate('/app/projects', { replace: true }) } catch (e) { setError(reason(e)); setBusy(false) }
  }
  if (!ask) return <button className="cursor-pointer text-sm text-muted hover:text-danger" onClick={() => setAsk(true)}>Delete this project</button>
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-soft">It moves to Deleted projects with everything in it. An admin can bring it back or delete it for good.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-ghost text-danger" disabled={busy} onClick={remove}>{busy ? 'Moving…' : 'Move to Deleted projects'}</button>
        <button className="btn-ghost" disabled={busy} onClick={() => setAsk(false)}>Keep it</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
