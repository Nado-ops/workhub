import { baseSupabase } from './supabase'

/** Call the Work Hub server (worker/index.ts) with your login, e.g. serverApi('users/invite', {...}). */
export async function serverApi<T = unknown>(path: string, body: unknown = {}): Promise<T> {
  // During "View as" the server would act as YOU, not the person you're previewing — so only harmless status checks run.
  let previewing = false
  try { previewing = Boolean(sessionStorage.getItem('workhub:preview')) } catch { /* storage unavailable */ }
  if (previewing && !['cms/status', 'users/preview'].includes(path)) {
    throw new Error('This is a preview, so nothing can be changed.')
  }
  const { data } = await baseSupabase.auth.getSession()
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const out = await res.json().catch(() => ({ error: `The server didn’t answer (${res.status}).` }))
  if (!res.ok) {
    const { error, retry_after } = out as { error?: string; retry_after?: number }
    // retryAfter: seconds to wait when another service (e.g. Freshdesk) asked us to slow down
    throw Object.assign(new Error(error ?? 'Something went wrong'), { retryAfter: retry_after })
  }
  return out as T
}
