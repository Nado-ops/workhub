import { supabase } from './supabase'
import { friendlyError, RESOURCE_KINDS, type FullProject, type ResourceKind } from './projects'
import { PHASES } from './format'
import type { ItemStatus } from '../components/ProjectChecklist'
import type { ProjectPhase } from './types'

// Reading and saving a project file (see src/components/ImportWork.tsx). Example: supabase/seeds/to_elevate_website.json

export interface ImportItem { area: string | null; title: string; status: ItemStatus; done_on: string | null; waiting_on: string | null; notes: string | null }
export interface ProjectImport {
  for: string | null
  summary: string | null
  phase: ProjectPhase | null
  items: ImportItem[]
  links: { kind: ResourceKind; label: string; url: string; note: string | null }[]
  updates: { happened_on: string; kind: 'note' | 'decision'; body: string }[]
  steps: { title: string; owner: string | null; details: string | null }[]
}
/** A checklist item with the same title in another project of the same client. */
export interface OtherItem { id: string; title: string; status: ItemStatus; project: { id: string; name: string } }

export { friendlyError }

type Raw = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const oneOf = <T extends string>(options: readonly T[], v: unknown, fallback: T): T => (options.includes(v as T) ? (v as T) : fallback)

/** Turn the file's text into a checked list. Throws a readable message if it isn't a project file. */
export function readImport(json: string): ProjectImport {
  let raw: Raw
  try { raw = JSON.parse(json) as Raw } catch { throw new Error('That isn’t a project file. Choose the .json file you were given.') }
  if (raw?.format !== 'workhub-project') throw new Error('That isn’t a Work Hub project file.')
  const list = (key: string) => (Array.isArray(raw[key]) ? (raw[key] as Raw[]) : [])
  const need = (v: unknown, what: string) => {
    const t = text(v)
    if (!t) throw new Error(`The file has a ${what} without its text.`)
    return t
  }
  return {
    for: text(raw.for),
    summary: text(raw.summary),
    phase: PHASES.includes(raw.phase as ProjectPhase) ? (raw.phase as ProjectPhase) : null,
    items: list('items').map((i) => ({
      area: text(i.area), title: need(i.title, 'checklist item'), status: oneOf(['todo', 'doing', 'waiting', 'done'], i.status, 'todo'),
      done_on: day(i.done_on), waiting_on: text(i.waiting_on), notes: text(i.notes),
    })),
    links: list('links').map((l) => {
      const url = need(l.url, 'link')
      if (!/^https?:\/\//i.test(url)) throw new Error('Every link in the file must start with https://')
      return { kind: oneOf(RESOURCE_KINDS, l.kind, 'Other'), label: need(l.label, 'link'), url, note: text(l.note) }
    }),
    updates: list('updates').map((u) => {
      const happened_on = day(u.happened_on)
      if (!happened_on) throw new Error('A note in the file has no date.')
      return { happened_on, kind: oneOf(['note', 'decision'], u.kind, 'note'), body: need(u.body, 'note') }
    }),
    steps: list('steps').map((s) => ({ title: need(s.title, 'step'), owner: text(s.owner), details: text(s.details) })),
  }
}

/** Stop with a readable message if the database refused something. */
async function ok<T>(query: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await query
  if (error) throw new Error(friendlyError(error))
  return data
}

/**
 * Save the file into the project. Safe to run again: anything already there (same title, link or note) is skipped.
 * `moving` = the same work found under another project; it is moved here instead of added a second time.
 */
export async function runImport(project: FullProject, file: ProjectImport, moving: OtherItem[]) {
  const [items, links, updates, steps] = await Promise.all([
    ok(supabase.from('project_items').select('title, position').eq('project_id', project.id)),
    ok(supabase.from('project_resources').select('url').eq('project_id', project.id)),
    ok(supabase.from('project_updates').select('body').eq('project_id', project.id)),
    ok(supabase.from('workflow_steps').select('title, position').eq('project_id', project.id)),
  ])
  const here = new Set((items ?? []).map((i) => i.title as string))
  const start = Math.max(0, ...(items ?? []).map((i) => i.position as number)) + 1
  const wanted = file.items.map((i, n) => ({ ...i, position: start + n })).filter((i) => !here.has(i.title))

  // 1. Move what is already listed under another project (one row per title)
  const moved = new Set<string>()
  for (const item of wanted) {
    const row = moving.find((m) => m.title === item.title)
    if (!row) continue
    const finished = item.status === 'done' && row.status !== 'done'
    await ok(supabase.from('project_items').update({
      project_id: project.id, area: item.area, position: item.position,
      ...(finished ? { status: 'done', done_on: item.done_on, waiting_on: null, client_visible: true } : {}),
    }).eq('id', row.id))
    moved.add(item.title)
  }

  // 2. Add the rest. Finished work is shown to the client, open work stays with the team.
  const fresh = wanted.filter((i) => !moved.has(i.title))
  if (fresh.length) {
    const added = await ok(supabase.from('project_items')
      .insert(fresh.map((i) => ({ ...i, project_id: project.id, client_visible: i.status === 'done' }))).select('id, title'))
    // The database fills in today's date for finished work. Where the file has no date, leave it empty (shows as "Earlier").
    const undated = new Set(fresh.filter((i) => i.status === 'done' && !i.done_on).map((i) => i.title))
    const ids = (added ?? []).filter((r) => undated.has(r.title as string)).map((r) => r.id as string)
    if (ids.length) await ok(supabase.from('project_items').update({ done_on: null }).in('id', ids))
  }

  // 3. Links, notes and how-to steps
  const newLinks = file.links.filter((l) => !(links ?? []).some((r) => r.url === l.url))
  if (newLinks.length) await ok(supabase.from('project_resources').insert(newLinks.map((l) => ({ ...l, project_id: project.id }))))
  const newUpdates = file.updates.filter((u) => !(updates ?? []).some((r) => r.body === u.body))
  if (newUpdates.length) await ok(supabase.from('project_updates').insert(newUpdates.map((u) => ({ ...u, project_id: project.id }))))
  const firstStep = Math.max(-1, ...(steps ?? []).map((s) => s.position as number)) + 1
  const newSteps = file.steps.filter((s) => !(steps ?? []).some((r) => r.title === s.title))
  if (newSteps.length) await ok(supabase.from('workflow_steps').insert(newSteps.map((s, n) => ({ ...s, project_id: project.id, position: firstStep + n }))))

  // 4. The project itself: the phase, and the summary if there isn't one yet
  const changes = { ...(file.phase ? { phase: file.phase } : {}), ...(file.summary && !project.summary ? { summary: file.summary } : {}) }
  if (Object.keys(changes).length) await ok(supabase.from('projects').update(changes).eq('id', project.id))
}
