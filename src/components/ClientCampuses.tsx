import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useCampuses } from '../lib/campuses'
import { capital, useSiteWord } from '../lib/siteWord'
import { useAuth } from '../auth/AuthProvider'

/**
 * Campuses of one client (Clients page). Admins add, rename and remove them; staff just see them.
 * Removing a campus keeps its tickets and projects — they just lose the campus tag (migration 032).
 */
export default function ClientCampuses({ clientId, onChange }: { clientId: string; onChange: () => void }) {
  const word = useSiteWord()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const { campuses, reload: reloadList } = useCampuses(clientId)
  const reload = () => { reloadList(); onChange() }
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.from('campuses').insert({ client_id: clientId, name: name.trim(), sort: campuses.length })
    if (error) return setError(error.code === '23505' ? `There’s already ${word.add} with that name.` : error.message)
    setName('')
    reload()
  }

  async function rename(id: string) {
    setError(null)
    const { error } = await supabase.from('campuses').update({ name: editName.trim() }).eq('id', id)
    if (error) return setError(error.code === '23505' ? `There’s already ${word.add} with that name.` : error.message)
    setEditing(null)
    reload()
  }

  async function remove(id: string, campusName: string) {
    if (!window.confirm(`Remove ${campusName}? Its tickets and projects stay, without ${word.add}.`)) return
    const { error } = await supabase.from('campuses').delete().eq('id', id)
    if (error) setError(error.message)
    else reload()
  }

  // Staff only see the section when there's something to show
  if (!isAdmin && campuses.length === 0) return null

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <div>
        <h3 className="font-semibold">{capital(word.many)}</h3>
        <p className="text-xs text-muted">The places of this client. Each one gets its own view at the top of this page.</p>
      </div>
      {campuses.length === 0 && <p className="text-sm text-muted">None yet. Add them if this client has more than one place.</p>}
      <ul className="flex flex-col gap-1">
        {campuses.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
            {editing === c.id ? (
              <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); rename(c.id) }}>
                <input className="input h-9" aria-label={`${capital(word.one)} name`} required value={editName} onChange={(e) => setEditName(e.target.value)} />
                <button className="btn-ghost h-9">Save</button>
                <button type="button" className="text-xs text-muted" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <span className="font-medium">{c.name}</span>
                {isAdmin && (
                  <span className="flex gap-3">
                    <button className="text-xs text-muted hover:text-text" onClick={() => { setEditing(c.id); setEditName(c.name) }}>Rename</button>
                    <button className="text-xs text-muted hover:text-danger" onClick={() => remove(c.id, c.name)}>Remove</button>
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <form onSubmit={add} className="flex gap-2">
          <input className="input flex-1" aria-label={`New ${word.one}`} placeholder={`Name of the ${word.one}`} required value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-ghost h-11">Add</button>
        </form>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}
