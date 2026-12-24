import { supabase } from './supabase'

// Deleting a project is done in two steps (migration 041): it first moves to "Deleted projects",
// where an admin can bring it back or delete it for good.

export interface DeletedProject { id: string; name: string; client: string | null; deleted_at: string; deleted_by: string | null }

const readable = (e: { message: string; code?: string }) =>
  e.code === 'PGRST202' // the database doesn't know the function yet
    ? 'Deleting switches on once migration 041 has been run in the Supabase SQL Editor. Nothing was deleted.'
    : e.message

/** Run one of the database functions. Throws a readable message if it was refused. */
async function run(fn: 'bin_project' | 'restore_project' | 'purge_project', id: string) {
  const { error } = await supabase.rpc(fn, { p_id: id })
  if (error) throw new Error(readable(error))
}

export const binProject = (id: string) => run('bin_project', id)
export const restoreProject = (id: string) => run('restore_project', id)

/** Delete for good: its files first, then the project with everything in it. */
export async function purgeProject(id: string) {
  const bucket = supabase.storage.from('project-files')
  // The list comes in pages of 100, so repeat until the folder is empty
  for (;;) {
    const list = await bucket.list(id)
    if (list.error) throw new Error(`Its files could not be checked, so nothing was deleted: ${list.error.message}`)
    if (!list.data.length) break
    const gone = await bucket.remove(list.data.map((f) => `${id}/${f.name}`))
    if (gone.error || !gone.data.length) throw new Error('Its files could not be removed, so the project was kept.')
  }
  await run('purge_project', id)
}

/** Admins only; empty for everyone else, and before migration 041 is run. */
export async function listDeletedProjects(): Promise<DeletedProject[]> {
  const { data } = await supabase.rpc('deleted_projects')
  return (data as DeletedProject[] | null) ?? []
}
