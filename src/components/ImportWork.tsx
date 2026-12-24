import { useState, type ChangeEvent } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError, readImport, runImport, type OtherItem, type ProjectImport } from '../lib/projectImport'
import type { FullProject } from '../lib/projects'

/**
 * Fill a project from a file: checklist, work done, links, notes and how-to steps in one go.
 * Shows what is in the file first; nothing is saved until you click Import.
 */
export default function ImportWork({ project, onClose, onSaved }: { project: FullProject; onClose: () => void; onSaved: () => void }) {
  const [file, setFile] = useState<ProjectImport | null>(null)
  const [elsewhere, setElsewhere] = useState<OtherItem[]>([]) // the same work, listed under another project of this client
  const [move, setMove] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    setFile(null); setElsewhere([]); setError(null)
    const picked = e.target.files?.[0]
    if (!picked) return
    try {
      const parsed = readImport(await picked.text())
      if (project.client_id) {
        const { data, error } = await supabase.from('project_items')
          .select('id, title, status, project:projects!inner(id, name, client_id)')
          .eq('project.client_id', project.client_id).neq('project_id', project.id)
        if (error) throw new Error(friendlyError(error))
        const titles = new Set(parsed.items.map((i) => i.title))
        setElsewhere((data as unknown as OtherItem[]).filter((i) => titles.has(i.title)))
      }
      setFile(parsed)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That file could not be read.')
    }
  }

  async function save() {
    if (!file) return
    setBusy(true); setError(null)
    try {
      await runImport(project, file, move ? elsewhere : [])
      onSaved()
    } catch (err) {
      setError(`${err instanceof Error ? err.message : 'Something went wrong.'} You can click Import again: nothing is added twice.`)
      setBusy(false)
    }
  }

  const from = [...new Set(elsewhere.map((i) => i.project.name))].join(', ')
  return (
    <section aria-labelledby="import-title" className="card flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="import-title" className="text-lg font-semibold">Import work</h2>
        <button className="btn-ghost" onClick={onClose}>Close</button>
      </div>
      <label className="label">Project file (.json)
        <input className="input py-2" type="file" accept=".json,application/json" onChange={choose} />
      </label>
      {file && (
        <div className="flex flex-col gap-3 text-sm">
          {file.for && <p>This file is for <b>{file.for}</b>. You are adding it to <b>{project.name}</b>.</p>}
          <p className="text-soft">
            {file.items.filter((i) => i.status === 'done').length} finished and {file.items.filter((i) => i.status !== 'done').length} open checklist items,{' '}
            {file.steps.length} how-to steps, {file.updates.length} notes and {file.links.length} links. Anything already in this project is skipped.
          </p>
          {project.client_id && <p className="text-soft">Finished work and the how-to steps are shown to the client.</p>}
          {elsewhere.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" checked={move} onChange={(e) => setMove(e.target.checked)} />
              <span>Move {elsewhere.length} of these over from {from}, so they aren’t listed in both projects</span>
            </label>
          )}
          <button className="btn-primary self-start" disabled={busy} onClick={save}>{busy ? 'Importing…' : 'Import'}</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  )
}
