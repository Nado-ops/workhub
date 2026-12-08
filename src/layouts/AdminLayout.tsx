import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { canDo, useAuth } from '../auth/AuthProvider'
import type { Permission, Role } from '../lib/types'
import NotificationBell from '../components/NotificationBell'
import ThemeToggle from '../components/ThemeToggle'

interface Item {
  to: string
  label: string
  staffLabel?: string
  roles: Role[] // who sees this menu item
  perm?: Permission // …and, for staff, which custom-role power they need
}

const MAIN: Item[] = [
  { to: '/app', label: 'Overview', roles: ['admin', 'staff'] },
  { to: '/app/my-work', label: 'My work', roles: ['admin', 'staff'] },
  { to: '/app/tasks', label: 'Tasks', roles: ['admin', 'staff'] },
  { to: '/app/calendar', label: 'Calendar', roles: ['admin', 'staff'] },
  { to: '/app/tickets', label: 'Support tickets', roles: ['admin', 'staff'] },
  { to: '/app/clients', label: 'Clients', roles: ['admin', 'staff'] },
  { to: '/app/projects', label: 'Projects', roles: ['admin', 'staff'] },
  { to: '/app/websites', label: 'Websites', roles: ['admin', 'staff'] },
  { to: '/app/brand', label: 'Brand library', roles: ['admin', 'staff'] },
  { to: '/app/logins', label: 'Logins vault', roles: ['admin', 'staff'] },
  { to: '/app/pipeline', label: 'CRM pipeline', roles: ['admin', 'staff'] },
  { to: '/app/finance', label: 'Finance', roles: ['admin', 'staff'], perm: 'finance' },
  { to: '/app/vendors', label: 'Vendors', roles: ['admin', 'staff'], perm: 'finance' },
  { to: '/app/reports', label: 'Reports', roles: ['admin', 'staff'] },
  { to: '/app/study', label: 'Study reminders', roles: ['admin'] },
  { to: '/app/study/library', label: 'Study library', roles: ['admin'] },
]

const WORKSPACE: Item[] = [
  { to: '/app/announcements', label: 'Announcements', roles: ['admin', 'staff'] },
  { to: '/app/knowledge', label: 'Knowledge base', roles: ['admin', 'staff'] },
  { to: '/app/compliance', label: 'Compliance', roles: ['admin', 'staff'] },
  { to: '/app/hr', label: 'HR & people', staffLabel: 'My HR', roles: ['admin', 'staff'] },
  { to: '/app/team', label: 'Team & settings', roles: ['admin'] },
  { to: '/app/activity', label: 'Activity log', roles: ['admin'] },
]

/** The admin & staff shell: menu on the left, the page on the right. */
export default function AdminLayout() {
  const { profile, signOut } = useAuth()
  const { pathname } = useLocation()
  const links = useRef<HTMLDivElement>(null)
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const menuOpen = menuPath === pathname
  const closeMenu = () => setMenuPath(null)
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuPath(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])
  useEffect(() => {
    if (menuPath !== null && menuPath !== pathname) setMenuPath(null)
  }, [menuPath, pathname])
  // If the menu has to scroll, keep the page you're on in view.
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px)').matches && !menuOpen) return
    links.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname, menuOpen])
  const role = profile?.role ?? 'staff'
  const visible = (items: Item[]) => items.filter((i) => i.roles.includes(role) && (!i.perm || canDo(profile, i.perm)))

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center rounded-lg px-2.5 py-1.5 text-sm md:min-h-0 no-underline ${isActive ? 'bg-sidebar-active font-medium text-text shadow-sm' : 'text-soft hover:bg-hover hover:text-text'}`

  return (
    // Apple-style shell: a grey side menu flush on the left (like Finder or Mail), the page on the right.
    <div className="flex min-h-screen flex-wrap items-start max-md:content-start">
      {/* On wider screens the menu stays put while the page scrolls. It is never taller than the window:
          the logo and your name stay pinned, and only the links scroll if they don't fit. */}
      <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-line bg-panel/90 px-4 py-2 backdrop-blur-xl md:hidden">
        <button type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="grid size-11 place-items-center rounded-xl text-soft hover:bg-hover"><MobileIcon name="menu" /></button>
        <NavLink to="/app" end className="font-semibold text-text no-underline">Work Hub</NavLink>
        <NotificationBell />
      </header>
      {menuOpen && <button type="button" aria-label="Close navigation backdrop" onClick={closeMenu} className="fixed inset-0 z-40 bg-black/40 md:hidden" />}
      <nav id="workhub-menu" aria-label="Main" className={`${menuOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-50 h-dvh w-[min(85%,320px)] flex-col border-r border-line bg-sidebar p-3 shadow-xl md:sticky md:top-0 md:bottom-auto md:z-auto md:flex md:w-60 md:shadow-none`}>
        <div className="mb-3 flex items-center justify-between gap-2 px-2 pt-1">
          <NavLink to="/app" end onClick={closeMenu} className="no-underline text-text">
            {/* Dark-text logo on the light menu, light logo in dark mode */}
            <img src="/logo-wordmark.png" alt="Work Hub" className="h-8 w-auto dark:hidden" />
            <img src="/logo-wordmark-light.png" alt="Work Hub" className="hidden h-8 w-auto dark:block" />
          </NavLink>
          <div className="hidden md:block"><NotificationBell /></div>
          <button type="button" aria-label="Close navigation" onClick={closeMenu} className="grid size-11 place-items-center rounded-xl text-soft hover:bg-hover md:hidden"><MobileIcon name="close" /></button>
        </div>

        <div ref={links} className="nav-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
        <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-muted">Main</p>
        {visible(MAIN).map((i) => (
          <NavLink key={i.to} to={i.to} onClick={closeMenu} end={i.to === '/app' || i.to === '/app/study'} className={link}>
            {i.label}
          </NavLink>
        ))}

        <p className="px-2.5 pt-4 pb-1 text-[11px] font-semibold text-muted">Workspace</p>
        {visible(WORKSPACE).map((i) => (
          <NavLink key={i.to} to={i.to} onClick={closeMenu} className={link}>
            {role === 'staff' && i.staffLabel && !canDo(profile, 'hr') ? i.staffLabel : i.label}
          </NavLink>
        ))}

        </div>

        <div className="mt-3 shrink-0 border-t border-line px-2.5 pt-3">
          <ThemeToggle className="mb-3" />
          <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</p>
          <p className="text-xs text-muted capitalize">{role}{role === 'staff' && profile?.custom_role ? ` · ${profile.custom_role.name}` : ''}</p>
          <button onClick={signOut} className="mt-2 text-xs text-muted hover:text-text cursor-pointer">Sign out</button>
        </div>
      </nav>

      <main className="min-w-0 w-full flex-[999_1_560px] p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:w-auto md:px-8 md:py-7">
        <Outlet />
      </main>
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-line bg-panel/90 px-2 pt-1 pb-[calc(.25rem+env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden">
        {visible(MAIN).filter((i) => ['/app', '/app/tasks', '/app/calendar'].includes(i.to)).map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === '/app'} onClick={closeMenu}
            className={({ isActive }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs no-underline ${isActive ? 'text-accent-text font-semibold' : 'text-muted'}`}>
            <MobileIcon name={i.to === '/app' ? 'home' : i.to === '/app/tasks' ? 'tasks' : 'calendar'} />
            {i.to === '/app' ? 'Home' : i.label}
          </NavLink>
        ))}
        <button type="button" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs text-muted"><MobileIcon name="menu" />More</button>
      </nav>
    </div>
  )
}

/** Small inline icons keep mobile navigation independent of an icon library. */
function MobileIcon({ name }: { name: 'home' | 'tasks' | 'calendar' | 'menu' | 'close' }) {
  const paths = {
    home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
    tasks: 'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2',
    calendar: 'M3 7h18v14H3ZM3 11h18M7 3v6M17 3v6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'm6 6 12 12M18 6 6 18',
  }
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
