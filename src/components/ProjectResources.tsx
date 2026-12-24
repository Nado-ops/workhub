import { useState, type FormEvent } from 'react'
import { ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { friendlyError, RESOURCE_KINDS, type ProjectResource, type ResourceKind } from '../lib/projects'

/** Every link that belongs to a project, grouped by kind. Team only. */
export default function ProjectResources({ projectId, rows, onChange }: { projectId: string; rows: ProjectResource[]; onChange: () => void }) {
  const [editing, setEditing] = useState<string | null>(null) // id of the link being edited
  const [error, setError] = useState<string | null>(null)

  async function remove(r: ProjectResource) {
    if (!window.confirm(`Remove "${r.label}" from this project?`)) return
    const { error } = await supabase.from('project_resources').delete().eq('id', r.id)
    if (error) setError(friendlyError(error))
    else onChange()
  }

  return (
    <div className="flex flex-col gap-5">
      {rows.length === 0 && <p className="text-sm text-muted">No links yet. Add the live site, the code and the dashboards you use for this project.</p>}
      {RESOURCE_KINDS.filter((k) => rows.some((r) => r.kind === k)).map((kind) => (
        <section key={kind} aria-label={kind}>
          <h3 className="mb-1 text-sm font-semibold text-soft">{kind}</h3>
          <ul className="divide-y divide-line">
            {rows.filter((r) => r.kind === kind).map((r) => editing === r.id ? (
              <li key={r.id} className="py-3.5">
                <LinkForm projectId={projectId} link={r} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onChange() }} />
              </li>
            ) : (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="group min-w-0 flex-1 text-text no-underline">
                  <span className="flex items-center gap-2 text-sm font-medium group-hover:text-accent-text">
                    {r.label}<ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" className="text-muted" />
                  </span>
                  <span className="block truncate text-xs text-muted">{r.note || r.url.replace(/^https?:\/\//, '')}</span>
                </a>
                <button className="btn-ghost h-9 px-3 text-xs" onClick={() => setEditing(r.id)} aria-label={`Edit ${r.label}`}>Edit</button>
                <button className="btn-ghost h-9 px-3 text-xs" onClick={() => remove(r)} aria-label={`Remove ${r.label}`}>Remove</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="border-t border-line pt-4">
        <LinkForm projectId={projectId} link={null} onSaved={onChange} />
      </div>
    </div>
  )
}

/** One form for both jobs: adding a new link (link = null) and editing one that is already there. */
function LinkForm({ projectId, link, onSaved, onCancel }: { projectId: string; link: ProjectResource | null; onSaved: () => void; onCancel?: () => void }) {
  const [f, setF] = useState({ label: link?.label ?? '', url: link?.url ?? '', kind: link?.kind ?? ('Dashboard' as ResourceKind), note: link?.note ?? '' })
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }))

  async function save(e: FormEvent) {
    e.preventDefault()
    const url = f.url.trim()
    // Only web links: this also stops "javascript:" links
    if (!/^https?:\/\//i.test(url)) return setError('The link must start with https://')
    const row = { label: f.label.trim(), url, kind: f.kind, note: f.note.trim() || null }
    const { error } = link
      ? await supabase.from('project_resources').update(row).eq('id', link.id)
      : await supabase.from('project_resources').insert({ ...row, project_id: projectId })
    if (error) return setError(friendlyError(error))
    setError(null)
    if (!link) setF((cur) => ({ ...cur, label: '', url: '', note: '' })) // ready for the next link
    onSaved()
  }

  return (
    <form onSubmit={save} aria-label={link ? `Edit ${link.label}` : 'Add a link'} className="flex flex-wrap items-end gap-3">
      <label className="label flex-[2_1_180px]">Name
        <input className="input" required autoFocus={!!link} maxLength={120} value={f.label} onChange={(e) => set('label', e.target.value)} placeholder="Cloudflare dashboard" />
      </label>
      <label className="label flex-[3_1_220px]">Link
        <input className="input" required type="url" maxLength={500} value={f.url} onChange={(e) => set('url', e.target.value)} placeholder="https://" />
      </label>
      <label className="label flex-[1_1_130px]">Kind
        <select className="input" value={f.kind} onChange={(e) => set('kind', e.target.value)}>
          {RESOURCE_KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
      </label>
      <label className="label flex-[2_1_200px]">Note (optional)
        <input className="input" maxLength={300} value={f.note} onChange={(e) => set('note', e.target.value)} />
      </label>
      <button className="btn-primary">{link ? 'Save' : 'Add link'}</button>
      {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
      {!link && <p className="basis-full text-xs text-muted">Links only. Keep usernames and passwords in the Logins vault.</p>}
      {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
    </form>
  )
}
