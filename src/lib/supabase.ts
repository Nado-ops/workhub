import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Remember the link someone arrived with before Supabase tidies it away.
// Invite and password-reset emails add "type=invite" / "type=recovery",
// and those people need to choose a password first.
export const setPasswordFlow = { pending: /type=(invite|recovery)/.test(window.location.hash) }

// These come from .env.local (on your PC) or from Cloudflare's
// environment variables (when it's live). See .env.example.
export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

/** Your own connection (your login). Sign-in, sign-out and the server calls always use this one. */
export const baseSupabase = createClient(supabaseUrl ?? 'http://localhost', supabaseAnonKey ?? 'missing-key')

// The connection pages read and write through. Normally it's yours; during "View as"
// (src/lib/preview.ts) it's swapped for a read-only one logged in as the person you're previewing.
let active: SupabaseClient = baseSupabase
export function setActiveClient(client: SupabaseClient | null) {
  active = client ?? baseSupabase
}

/**
 * The connection every page uses: `supabase.from('tickets')…`.
 * It passes each call on to the active connection, except `auth` (who is logged in), which is always yours.
 */
export const supabase = new Proxy(baseSupabase, {
  get(_target, prop) {
    const target = prop === 'auth' ? baseSupabase : active
    const value = Reflect.get(target, prop, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
}) as typeof baseSupabase
