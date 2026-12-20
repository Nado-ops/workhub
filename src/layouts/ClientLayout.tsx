import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'

const LINKS = [
  { to: '/portal', label: 'Dashboard', end: true },
  { to: '/portal/tickets', label: 'My tickets' },
  { to: '/portal/projects', label: 'My projects' },
  { to: '/portal/website', label: 'My website' },
  { to: '/portal/invoices', label: 'Quotes & invoices' },
  { to: '/portal/report', label: 'Monthly report' },
  { to: '/portal/work-report', label: 'Work done' },
]

/** The client portal shell: a header across the top. */
export default function ClientLayout() {
  const { profile, signOut } = useAuth()
  const [company, setCompany] = useState('')

  useEffect(() => {
    if (!profile?.client_id) return
    supabase.from('clients').select('name').eq('id', profile.client_id).single()
      .then(({ data }) => setCompany(data?.name ?? ''))
  }, [profile?.client_id])

  return (
    <div className="flex flex-col">
      {/* Frosted dark header that stays at the top while scrolling */}
      <header className="sticky top-0 z-40 border-b border-line bg-sidebar/80 backdrop-blur-xl backdrop-saturate-150">
       <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-accent/30 to-accent/5 ring-1 ring-accent/25"><img src="/logo-mark-light-sm.png" alt="Work Hub" className="h-6 w-auto" /></span>
          <div>
            <p className="text-sm font-semibold">{company || 'Your company'}</p>
            <p className="text-xs text-muted">Support portal</p>
          </div>
        </div>
        <nav aria-label="Client" className="flex flex-wrap gap-0.5 rounded-full border border-line bg-sidebar p-1">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `rounded-full px-3.5 py-1.5 text-sm no-underline ${isActive ? 'bg-sidebar-active font-semibold text-sidebar-active-text shadow-sm' : 'text-soft hover:bg-hover hover:text-text'}`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <span className="text-sm text-soft">{profile?.full_name || profile?.email}</span>
          <button onClick={signOut} className="btn-ghost h-9">Sign out</button>
        </div>
       </div>
      </header>
      <main data-shell className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-5">
        <Outlet />
      </main>
    </div>
  )
}
