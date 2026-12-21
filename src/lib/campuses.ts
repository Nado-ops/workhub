import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/** A campus (or site/branch) inside one client, e.g. The Leadership College's junior campus (migration 032). */
export interface Campus {
  id: string
  client_id: string
  name: string
  sort: number
}

/**
 * The campuses of one client, in order. Empty list when the client has none (most clients),
 * so screens can simply hide the campus picker.
 * Before migration 032 is run the table doesn't exist: we quietly return an empty list.
 */
export function useCampuses(clientId: string | null | undefined) {
  const [campuses, setCampuses] = useState<Campus[]>([])
  const [version, setVersion] = useState(0) // bump to load again after a change

  useEffect(() => {
    if (!clientId) return
    let cancelled = false
    supabase.from('campuses').select('id, client_id, name, sort').eq('client_id', clientId)
      .order('sort').order('name')
      .then(({ data }) => { if (!cancelled) setCampuses((data as Campus[] | null) ?? []) })
    return () => { cancelled = true }
  }, [clientId, version])

  return { campuses: clientId ? campuses : [], reload: () => setVersion((v) => v + 1) }
}

/**
 * Runs a query that also fetches the campus name (`campus:campuses(name)`).
 * If migration 032 hasn't been run yet, Supabase doesn't know "campuses", so we run it again without —
 * that way the Tickets page keeps working whichever order the deploy and the migration happen in.
 * `run` gets either 'campus:campuses(name), ' or '' to put inside its select.
 */
export async function withCampus<R extends { error: { message: string } | null }>(run: (campus: string) => PromiseLike<R>): Promise<R> {
  const first = await run('campus:campuses(name), ')
  if (first.error && /campus/i.test(first.error.message)) return run('')
  return first
}
