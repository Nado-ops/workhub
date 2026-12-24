// "View as" — see Work Hub exactly as another person does (admins only, from Team & settings).
//
// The server (worker/users.ts → previewLogin) gives us a short-lived login for that person.
// We use it for reading only: this file blocks every change (adding, editing, deleting), so a
// preview can never do anything in their name. It lasts until you press "Exit preview", close
// the tab, or the login runs out (about an hour).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { setActiveClient, supabaseAnonKey, supabaseUrl } from './supabase'
import { serverApi } from './api'

export interface PreviewState {
  userId: string
  name: string
  accessToken: string
  expiresAt: number // seconds since 1970
}

const KEY = 'workhub:preview' // sessionStorage: this tab only
let state: PreviewState | null = null

// Database functions that only read, so they may run in a preview. Everything else that changes data is blocked.
const READ_ONLY_RPCS = ['client_month_report', 'client_work_report', 'my_vault_until', 'recent_emails', 'deleted_projects']

/** Lets reads through and refuses every change, as if the database said no. */
const readOnlyFetch: typeof fetch = (input, init) => {
  const method = (init?.method ?? 'GET').toUpperCase()
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const allowed =
    method === 'GET' || method === 'HEAD' ||
    READ_ONLY_RPCS.some((fn) => url.includes(`/rest/v1/rpc/${fn}`)) ||
    url.includes('/storage/v1/object/sign/') // opening a file makes a short signed link
  if (allowed) return fetch(input, init)
  return Promise.resolve(new Response(
    JSON.stringify({ message: 'This is a preview, so nothing can be changed.', code: 'preview' }),
    { status: 403, headers: { 'Content-Type': 'application/json' } },
  ))
}

function clientFor(token: string): SupabaseClient {
  return createClient(supabaseUrl ?? 'http://localhost', supabaseAnonKey ?? 'missing-key', {
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: readOnlyFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'workhub-preview' },
  })
}

function apply(next: PreviewState | null) {
  state = next
  setActiveClient(next ? clientFor(next.accessToken) : null)
}

// Pick up a preview that was running in this tab before a refresh.
try {
  const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as PreviewState | null
  if (saved && saved.expiresAt * 1000 > Date.now() + 30_000) apply(saved)
  else sessionStorage.removeItem(KEY)
} catch { /* storage unavailable */ }

export const getPreview = () => state

/** Start previewing someone, then open their home page (portal for clients, app for the team). */
export async function startPreview(userId: string, name: string, role: string) {
  const out = await serverApi<{ access_token: string; expires_at: number }>('users/preview', { user_id: userId })
  const next: PreviewState = { userId, name, accessToken: out.access_token, expiresAt: out.expires_at }
  try { sessionStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  window.location.assign(role === 'client' ? '/portal' : '/app')
}

/** Stop previewing: end that short login and go back to Team & settings as yourself. */
export async function endPreview() {
  const token = state?.accessToken
  try { sessionStorage.removeItem(KEY) } catch { /* storage unavailable */ }
  apply(null)
  if (token) {
    // Signs out only that preview login (not you, and not the person on their own devices)
    await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
      method: 'POST', headers: { apikey: supabaseAnonKey ?? '', Authorization: `Bearer ${token}` },
    }).catch(() => { /* it runs out by itself anyway */ })
  }
  window.location.assign('/app/team')
}
