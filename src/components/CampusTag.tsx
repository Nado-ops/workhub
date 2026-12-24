import { useState } from 'react'
import { capital, useSiteWord } from '../lib/siteWord'
import { linkToCampus, type Campus, type Taggable } from '../lib/campuses'

/** Small picker that links one thing (a login, a person, a website...) to a campus. Hidden when the client has no campuses. */
export default function CampusTag({ kind, id, name, value, campuses, onDone }: {
  kind: Taggable; id: string | number; name: string; value: string | null | undefined; campuses: Campus[]; onDone: () => void
}) {
  const word = useSiteWord()
  const [error, setError] = useState<string | null>(null)
  if (campuses.length === 0) return null
  async function change(campusId: string) {
    const message = await linkToCampus(kind, id, campusId || null)
    setError(message)
    if (!message) onDone()
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <select className="input h-9 w-auto max-w-[200px] text-sm" aria-label={`${capital(word.one)} for ${name}`} value={value ?? ''} onChange={(e) => change(e.target.value)}>
        <option value="">No {word.one}</option>
        {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
    </span>
  )
}
