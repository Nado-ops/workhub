import { supabase } from './supabase'

export interface ClientChoice { id: string; name: string; archived: boolean }

/**
 * Clients for the pickers around the app. Archived clients (migration 037) come last and are marked,
 * so old records that belong to them still show the right name.
 */
export async function listClients(): Promise<ClientChoice[]> {
  // '*' instead of naming archived_at: this keeps working before migration 037 has been run
  const { data } = await supabase.from('clients').select('*').order('name')
  const all = ((data ?? []) as { id: string; name: string; archived_at?: string | null }[])
    .map((c) => ({ id: c.id, name: c.archived_at ? `${c.name} (archived)` : c.name, archived: !!c.archived_at }))
  return [...all.filter((c) => !c.archived), ...all.filter((c) => c.archived)]
}
