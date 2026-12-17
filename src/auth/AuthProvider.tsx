import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Permission, Profile, ViewAs } from '../lib/types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  /** Admins only: see Work Hub as staff (optionally with a custom role) or as a client company. */
  startViewAs: (role: 'staff' | 'client', options: { roleId?: string | null; clientId?: string | null }) => Promise<string | null>
  stopViewAs: () => Promise<void>
}

interface ViewAsRow {
  until: string
  role: 'staff' | 'client'
  role_name: string | null
  permissions: Permission[]
  client_id: string | null
  client_name: string | null
}

const AuthContext = createContext<AuthState | null>(null)

/**
 * Keeps track of who is logged in and loads their profile
 * (name, role and company) from the `profiles` table.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [starting, setStarting] = useState(true)
  // Which user the current `profile` belongs to. Right after login the session
  // arrives first and the profile a moment later; until they match we're still loading.
  const [profileFor, setProfileFor] = useState<string | null>(null)

  async function loadProfile(userId: string | undefined) {
    if (!userId) {
      setProfile(null)
      setProfileFor(null)
      return
    }
    const { data } = await supabase
      .from('profiles')
      .select('id, email, full_name, job_title, role, client_id, role_id, custom_role:roles(name, permissions)')
      .eq('id', userId)
      .single()
    let next = (data as Profile | null) ?? null
    // "View as" (migration 029): the database is already answering as that person,
    // so the app takes on their role too: same menu, same pages, same portal.
    if (next?.role === 'admin') {
      const { data: rows } = await supabase.rpc('my_view_as')
      const v = (rows as ViewAsRow[] | null)?.[0]
      if (v) {
        const viewAs: ViewAs = { until: v.until, role: v.role, role_name: v.role_name, client_name: v.client_name }
        next = {
          ...next,
          role: v.role,
          client_id: v.role === 'client' ? v.client_id : null,
          custom_role: v.role === 'staff' && v.role_name ? { name: v.role_name, permissions: v.permissions } : null,
          view_as: viewAs,
        }
      }
    }
    setProfile(next)
    setProfileFor(userId)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      setStarting(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      // Load the profile outside the callback (Supabase recommends not awaiting in here)
      setTimeout(() => {
        loadProfile(newSession?.user.id).finally(() => setStarting(false))
      }, 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const [idleSeconds, setIdleSeconds] = useState<number | null>(null)
  const [idleLocked, setIdleLocked] = useState(false)
  const userId = session?.user.id
  useEffect(() => {
    if (!userId) {
      setIdleSeconds(null)
      setIdleLocked(false)
      return
    }
    const key = 'workhub:lastActivity:' + userId
    const limit = 15 * 60 * 1000
    let last = Date.now()
    let expired = false
    const read = () => {
      try { return Number(localStorage.getItem(key)) || 0 } catch { return 0 }
    }
    const save = () => {
      try { localStorage.setItem(key, String(last)) } catch { /* storage unavailable */ }
    }
    last = read() || last
    const logout = () => {
      if (expired) return
      expired = true
      setIdleLocked(true)
      setIdleSeconds(null)
      void supabase.auth.signOut({ scope: 'local' }).then(({ error }) => {
        if (!error) {
          try { localStorage.removeItem(key) } catch { /* storage unavailable */ }
          window.location.replace('/login')
        }
      }).catch(() => { /* keep protected content locked if offline */ })
    }
    const check = () => {
      if (expired) return
      last = Math.max(last, read())
      const remaining = limit - (Date.now() - last)
      if (remaining <= 0) logout()
      else setIdleSeconds(remaining <= 60000 ? Math.ceil(remaining / 1000) : null)
    }
    const activity = (event: Event) => {
      if (!event.isTrusted || expired) return
      check()
      if (expired || Date.now() - last >= 14 * 60 * 1000) return
      last = Date.now()
      save()
    }
    const stay = () => {
      check()
      if (expired) return
      last = Date.now()
      save()
      setIdleSeconds(null)
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart']
    events.forEach(event => window.addEventListener(event, activity, { passive: true }))
    window.addEventListener('storage', check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('workhub:stay', stay)
    const timer = window.setInterval(check, 1000)
    save()
    check()
    return () => {
      window.clearInterval(timer)
      events.forEach(event => window.removeEventListener(event, activity))
      window.removeEventListener('storage', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('workhub:stay', stay)
    }
  }, [userId])

  const loading = starting || (!!session && profileFor !== session.user.id)

  // "View as" ends by itself in the database; reload then so the page shows admin again.
  const viewAsUntil = profile?.view_as?.until
  useEffect(() => {
    if (!viewAsUntil) return
    const ms = new Date(viewAsUntil).getTime() - Date.now()
    const timer = window.setTimeout(() => window.location.assign('/app'), Math.max(ms, 0) + 1000)
    return () => window.clearTimeout(timer)
  }, [viewAsUntil])

  const value: AuthState = {
    session,
    profile,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
      try { if (userId) localStorage.removeItem('workhub:lastActivity:' + userId) } catch { /* storage unavailable */ }
    },
    refreshProfile: () => loadProfile(session?.user.id),
    startViewAs: async (role, { roleId = null, clientId = null }) => {
      const { error } = await supabase.rpc('set_view_as', { p_role: role, p_role_id: roleId, p_client: clientId, p_minutes: 60 })
      if (error) return error.message
      // A full reload so every page loads its data again under the new rules.
      window.location.assign(role === 'client' ? '/portal' : '/app')
      return null
    },
    stopViewAs: async () => {
      await supabase.rpc('set_view_as', { p_role: null, p_role_id: null, p_client: null })
      window.location.assign('/app')
    },
  }

  return <AuthContext.Provider value={value}>
    {idleLocked && session ? <div role="alert" style={{ padding: 32 }}>
      Your session has expired. <button onClick={() => { void supabase.auth.signOut({ scope: 'local' }).then(({ error }) => { if (!error) { try { if (userId) localStorage.removeItem('workhub:lastActivity:' + userId) } catch { /* storage unavailable */ } window.location.replace('/login') } }) }}>Return to login</button>
    </div> : <>
      {profile?.view_as && <ViewAsBanner viewAs={profile.view_as} onStop={value.stopViewAs} />}
      {children}
    </>}
    {!idleLocked && session && idleSeconds !== null && <div role="alertdialog" aria-modal="true" aria-label="Session expiring" style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.65)' }}>
      <div style={{ background: '#fff', color: '#172033', padding: 28, borderRadius: 16, maxWidth: 420, margin: 16 }}>
        <h2>Are you still there?</h2>
        <p>You will be signed out in {idleSeconds} seconds to protect your information.</p>
        <button autoFocus onClick={() => window.dispatchEvent(new Event('workhub:stay'))}>Stay signed in</button>
      </div>
    </div>}
  </AuthContext.Provider>
}

/** Shown on every page while an admin is using "View as". */
function ViewAsBanner({ viewAs, onStop }: { viewAs: ViewAs; onStop: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const who = viewAs.role === 'client'
    ? `a client at ${viewAs.client_name ?? 'this company'}`
    : `staff${viewAs.role_name ? ` with the ${viewAs.role_name} role` : ''}`
  const until = new Date(viewAs.until).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
  return (
    <div role="status" className="sticky top-0 z-[70] flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-line bg-warn-soft px-4 py-2 text-center text-sm text-text">
      <span>
        <strong>Viewing as {who}.</strong> You see exactly what they see, until {until}. Anything you change here is real.
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => { setBusy(true); void onStop() }}
        className="btn-primary h-9 px-3 text-sm"
      >
        {busy ? 'Switching back…' : 'Back to admin'}
      </button>
    </div>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export const isTeam = (p: Profile | null) => p?.role === 'admin' || p?.role === 'staff'

/** Can this person do X? Admins can do everything; staff only what their custom role allows. */
export const canDo = (p: Profile | null, permission: Permission) =>
  p?.role === 'admin' || (p?.role === 'staff' && !!p.custom_role?.permissions.includes(permission))

/** const can = useCan(); if (can('finance')) … */
export function useCan() {
  const { profile } = useAuth()
  return (permission: Permission) => canDo(profile, permission)
}
