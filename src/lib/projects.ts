import { supabase } from './supabase'
import type { Extra, Project } from './types'
import type { ProjectItem } from '../components/ProjectChecklist'

// Everything a project page needs (migration 035).

export const RESOURCE_KINDS = ['Live site', 'Code', 'Dashboard', 'Document', 'Design', 'Other'] as const
export type ResourceKind = (typeof RESOURCE_KINDS)[number]

export interface ProjectResource { id: string; project_id: string; label: string; url: string; kind: ResourceKind; note: string | null }
export interface ProjectUpdate {
  id: string; project_id: string; kind: 'note' | 'decision'; body: string; happened_on: string; created_at: string
  author: { full_name: string } | null
}
export type FullProject = Project & { client: { id: string; name: string } | null; extras: Extra[] }

interface DbError { message: string; code?: string }

/** The new tables or columns aren't there yet, because migration 035 hasn't been run. */
export const migrationMissing = (e: DbError | null) =>
  !!e && (['42P01', 'PGRST205', 'PGRST204'].includes(e.code ?? '') || /project_(items|resources|updates)/.test(e.message) && /find|exist/.test(e.message))

export const friendlyError = (e: DbError) =>
  migrationMissing(e) ? 'This part switches on once migration 035 has been run in the Supabase SQL Editor.' : e.message

export const UPDATE_SELECT = '*, author:profiles!project_updates_author_id_fkey(full_name)'

/** Load one project with its checklist, links and updates. */
export async function loadProject(id: string) {
  const [project, items, resources, updates] = await Promise.all([
    supabase.from('projects').select('*, client:clients(id, name), extras(*)').eq('id', id).maybeSingle(),
    supabase.from('project_items').select('*').eq('project_id', id).order('position').order('created_at'),
    supabase.from('project_resources').select('*').eq('project_id', id).order('kind').order('label'),
    supabase.from('project_updates').select(UPDATE_SELECT).eq('project_id', id).order('happened_on', { ascending: false }).order('created_at', { ascending: false }),
  ])
  return {
    project: project.data as FullProject | null,
    items: (items.data as ProjectItem[] | null) ?? [],
    resources: (resources.data as ProjectResource[] | null) ?? [],
    updates: (updates.data as ProjectUpdate[] | null) ?? [],
    error: project.error ?? items.error ?? resources.error ?? updates.error,
  }
}

/** Group what's blocked by who we're waiting on, biggest group first. */
export function blockedBy(items: ProjectItem[]) {
  const map = new Map<string, ProjectItem[]>()
  for (const i of items) {
    if (i.status !== 'waiting') continue
    const who = i.waiting_on?.trim() || 'Someone (not filled in)'
    map.set(who, [...(map.get(who) ?? []), i])
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length)
}
