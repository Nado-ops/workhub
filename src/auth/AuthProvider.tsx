import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { getPreview } from '../lib/preview'
import type { Permission, Profile } from '../lib/types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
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

  async function loadProfile(loggedInId: string | undefined) {
    // During "View as" we load the previewed person's profile, so menus and pages are theirs (src/lib/preview.ts)
    const userId = loggedInId ? (getPreview()?.userId ?? loggedInId) : undefined
    if (!userId) {
      setProfile(null)
      setProfileFor(null)
      return
    }
    const cols = 'id, email, full_name, job_title, role, client_id, role_id, custom_role:roles(name, permissions)'
    let { data, error } = await supabase.from('profiles').select(`${cols}, campus_id`).eq('id', userId).single()
    // campus_id arrives with migration 033; until it's run, load the profile without it so logins keep working
    if (error && /campus_id/i.test(error.message)) {
      ({ data } = await supabase.from('profiles').select(cols).eq('id', userId).single())
    }
    setProfile((data as Profile | null) ?? null)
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

  const loading = starting || (!!session && profileFor !== (getPreview()?.userId ?? session.user.id))

  const value: AuthState = {
    session,
    profile,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
      try { if (userId) localStorage.removeItem('workhub:lastActivity:' + userId) } catch { /* storage unavailable */ }
    },
    refreshProfile: () => loadProfile(session?.user.id),
  }

  return <AuthContext.Provider value={value}>
    {idleLocked && session ? <div role="alert" style={{ padding: 32 }}>
      Your session has expired. <button onClick={() => { void supabase.auth.signOut({ scope: 'local' }).then(({ error }) => { if (!error) { try { if (userId) localStorage.removeItem('workhub:lastActivity:' + userId) } catch { /* storage unavailable */ } window.location.replace('/login') } }) }}>Return to login</button>
    </div> : children}
    {!idleLocked && session && idleSeconds !== null && <div role="alertdialog" aria-modal="true" aria-label="Session expiring" style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.65)' }}>
      <div style={{ background: 'var(--color-panel)', color: 'var(--color-text)', border: '1px solid var(--color-line)', padding: 28, borderRadius: 16, maxWidth: 420, margin: 16 }}>
        <h2>Are you still there?</h2>
        <p>You will be signed out in {idleSeconds} seconds to protect your information.</p>
        <button autoFocus onClick={() => window.dispatchEvent(new Event('workhub:stay'))}>Stay signed in</button>
      </div>
    </div>}
  </AuthContext.Provider>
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
