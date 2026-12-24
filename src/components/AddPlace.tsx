import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Client } from '../lib/types'
import { capital, siteWord, SITE_WORDS } from '../lib/siteWord'

/** Admin: add a campus, shop, branch... to a client, right on the client page. The first time you also say what they are called. */
export default function AddPlace({ client, count, onDone, onClose }: { client: Client; count: number; onDone: () => void; onClose: () => void }) {
  const [word, setWord] = useState(client.site_word ?? 'campus')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canChoose = 'site_word' in client // the column is only there once migration 040 has been run

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    if (canChoose && word !== client.site_word) {
      const { error } = await supabase.from('clients').update({ site_word: word }).eq('id', client.id)
      if (error) { setBusy(false); return setError(error.message) }
    }
    const { error } = await supabase.from('campuses').insert({ client_id: client.id, name: name.trim(), sort: count })
    setBusy(false)
    if (error) return setError(error.code === '23505' ? `${client.name} already has one with that name.` : error.message)
    onDone()
  }

  return (
    <form onSubmit={save} className="card flex flex-wrap items-end gap-3 p-4">
      {canChoose && (
        <label className="label flex-[1_1_160px]">What is it
          <select className="input" value={word} onChange={(e) => setWord(e.target.value)}>
            {Object.entries(SITE_WORDS).map(([key, w]) => <option key={key} value={key}>{capital(w.one)}</option>)}
          </select>
        </label>
      )}
      <label className="label flex-[2_1_240px]">Name of the {siteWord(word).one}
        <input className="input" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn-primary" disabled={busy}>Add {siteWord(word).one}</button>
      <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
      {count > 0 && canChoose && word !== client.site_word && <p className="basis-full text-sm text-muted">All of this client’s places will be called {siteWord(word).many}.</p>}
      {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
    </form>
  )
}
