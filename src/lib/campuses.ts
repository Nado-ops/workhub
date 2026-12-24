import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { siteWord } from './siteWord'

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
  const [wordKey, setWordKey] = useState<string | null>(null) // campus, shop, branch... (migration 040)
  const [version, setVersion] = useState(0) // bump to load again after a change

  useEffect(() => {
    if (!clientId) return
    let cancelled = false
    supabase.from('campuses').select('id, client_id, name, sort').eq('client_id', clientId)
      .order('sort').order('name')
      .then(async ({ data }) => {
        if (cancelled) return
        setCampuses((data as Campus[] | null) ?? [])
        if (!data?.length) return
        const { data: client } = await supabase.from('clients').select('*').eq('id', clientId).maybeSingle()
        if (!cancelled) setWordKey((client as { site_word?: string } | null)?.site_word ?? null)
      })
    return () => { cancelled = true }
  }, [clientId, version])

  return { campuses: clientId ? campuses : [], word: siteWord(wordKey), reload: () => setVersion((v) => v + 1) }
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

/** What the client page is showing: everything (null), one campus (its id), or only what isn't linked to a campus yet. */
export type CampusView = string | null
export const NOT_LINKED = 'none'

/** Does something with this campus belong in the view? */
export function inView(view: CampusView, campusId: string | null | undefined) {
  if (view === null) return true
  return view === NOT_LINKED ? !campusId : campusId === view
}

/** The areas a campus is run by. Used for equipment and for the 5-year plan. */
export const AREAS = ['Internet', 'Network', 'Telephony', 'Cameras and access', 'Computers', 'Servers and power', 'Software', 'Website', 'Other'] as const

/** One thing installed at a client or campus (migration 038). */
export interface Asset {
  id: string
  client_id: string
  campus_id: string | null
  category: string
  name: string
  quantity: number
  model: string | null
  location: string | null
  provider: string | null
  provider_contact: string | null
  account_ref: string | null
  status: 'working' | 'problem' | 'planned' | 'retired'
  contract_ends: string | null
  notes: string | null
}

/** One line of the 5-year plan (migration 038). */
export interface PlanItem {
  id: string
  client_id: string
  campus_id: string | null
  year: number
  area: string
  title: string
  status: 'planned' | 'doing' | 'done'
  est_cost: number | null
  notes: string | null
}

const TABLES = {
  project: 'projects', ticket: 'tickets', task: 'tasks', person: 'contacts', website: 'sites', vendor: 'vendors', equipment: 'client_assets', plan: 'client_plans',
} as const
export type Taggable = keyof typeof TABLES | 'login'

/** Link something to a campus (or to the whole client with null). Returns an error message, or null when it worked. */
export async function linkToCampus(kind: Taggable, id: string | number, campusId: string | null): Promise<string | null> {
  if (kind === 'login') {
    const { error } = await supabase.rpc('credential_set_campus', { p_id: id, p_campus: campusId })
    return error?.message ?? null
  }
  const { data, error } = await supabase.from(TABLES[kind]).update({ campus_id: campusId }).eq('id', id).select('id')
  if (error) return error.message
  // The database says "0 rows" when your role may look at something but not change it
  return data.length ? null : 'You don’t have access to change this one.'
}

/** The five years the plan covers. From November the new year counts as year one, because that is what you are planning. */
export function planYears(): number[] {
  const now = new Date()
  const first = now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0)
  return [0, 1, 2, 3, 4].map((n) => first + n)
}
