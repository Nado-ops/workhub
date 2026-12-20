import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { canDo, useAuth } from '../auth/AuthProvider'
import type { Permission, Role } from '../lib/types'
import NotificationBell from '../components/NotificationBell'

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
  { to: '/app/requests', label: 'Requests', roles: ['admin', 'staff'] },
  { to: '/app/calendar', label: 'Calendar', roles: ['admin', 'staff'] },
  { to: '/app/tickets', label: 'Support tickets', roles: ['admin', 'staff'] },
  { to: '/app/clients', label: 'Clients', roles: ['admin', 'staff'] },
  { to: '/app/projects', label: 'Projects', roles: ['admin', 'staff'] },
  { to: '/app/websites', label: 'Websites', roles: ['admin', 'staff'] },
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
  { to: '/app/tools', label: 'Tools', roles: ['admin', 'staff'] },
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

  // The menu item for the page you're on (longest matching path), used for the breadcrumb in the top bar.
  const all = [...MAIN, ...WORKSPACE]
  const current = all
    .filter((i) => pathname === i.to || pathname.startsWith(i.to + '/'))
    .sort((x, y) => y.to.length - x.to.length)[0]
  const initials = (profile?.full_name || profile?.email || '?')
    .split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

  // Menu links: a rounded pill with an icon. The page you're on is a white pill with dark text.
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center gap-3 rounded-full px-3 py-2 text-sm no-underline transition-colors md:min-h-10 ${isActive
      ? 'bg-sidebar-active font-semibold text-sidebar-active-text shadow-[0_6px_20px_-8px_rgba(0,0,0,0.7)]'
      : 'text-soft hover:bg-hover hover:text-text'}`

  const section = (title: string, items: Item[]) => (
    <>
      <p className="px-3 pt-4 pb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">{title}</p>
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} onClick={closeMenu} end={i.to === '/app' || i.to === '/app/study'} className={link}>
          <NavIcon path={i.to} />
          <span className="truncate">{role === 'staff' && i.staffLabel && !canDo(profile, 'hr') ? i.staffLabel : i.label}</span>
        </NavLink>
      ))}
    </>
  )

  return (
    // Keystone-style shell: a floating dark side panel on the left, the page on the right with a slim top bar.
    <div className="flex min-h-screen flex-wrap items-start max-md:content-start">
      <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-line bg-panel/85 px-4 py-2 backdrop-blur-xl md:hidden">
        <button type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="grid size-11 place-items-center rounded-xl text-soft hover:bg-hover"><MobileIcon name="menu" /></button>
        <NavLink to="/app" end className="font-display text-xl text-text no-underline">Work Hub</NavLink>
        <NotificationBell />
      </header>
      {menuOpen && <button type="button" aria-label="Close navigation backdrop" onClick={closeMenu} className="fixed inset-0 z-40 bg-ink/70 backdrop-blur-sm md:hidden" />}
      {/* On wider screens the panel floats with a small gap and stays put while the page scrolls.
          The brand and your name stay pinned; only the links scroll if they don't fit. */}
      <nav id="workhub-menu" aria-label="Main" className={`${menuOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-50 h-dvh w-[min(85%,300px)] flex-col border-r border-line bg-sidebar p-3 shadow-2xl md:sticky md:top-3 md:z-auto md:m-3 md:mr-0 md:flex md:h-[calc(100dvh-1.5rem)] md:w-64 md:rounded-[28px] md:border md:shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)]`}>
        <div className="mb-1 flex items-center justify-between gap-2 rounded-2xl bg-raised/60 p-2">
          <NavLink to="/app" end onClick={closeMenu} className="flex min-w-0 items-center gap-2.5 no-underline text-text">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent/30 to-accent/5 ring-1 ring-accent/25">
              <img src="/logo-mark-light.png" alt="" className="h-6 w-auto" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">Work Hub</span>
              <span className="block truncate text-[11px] text-muted">Small steps. Real progress.</span>
            </span>
          </NavLink>
          <button type="button" aria-label="Close navigation" onClick={closeMenu} className="grid size-11 place-items-center rounded-xl text-soft hover:bg-hover md:hidden"><MobileIcon name="close" /></button>
        </div>

        <div ref={links} className="nav-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 pb-2">
          {section('Main', visible(MAIN))}
          {section('Workspace', visible(WORKSPACE))}
        </div>

        <div className="mt-2 flex shrink-0 items-center gap-2.5 rounded-2xl border border-line bg-raised/60 p-2.5">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{initials}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</p>
            <p className="truncate text-[11px] text-muted capitalize">{role}{role === 'staff' && profile?.custom_role ? ` · ${profile.custom_role.name}` : ''}</p>
          </div>
          <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="grid size-9 place-items-center rounded-full text-muted hover:bg-hover hover:text-text cursor-pointer"><MobileIcon name="signout" /></button>
        </div>
      </nav>

      <main data-shell className="min-w-0 w-full flex-[999_1_560px] p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:w-auto md:px-8 md:pt-3 md:pb-8">
        {/* Desktop top bar: where you are, today's date and time, notifications and you. */}
        <div className="mb-5 hidden items-center justify-between gap-4 md:flex">
          <p className="flex items-center gap-2 text-xs text-muted">
            <span>Work Hub</span>
            {current && current.to !== '/app' && <><span aria-hidden="true">›</span><span className="font-medium text-soft">{current.label}</span></>}
          </p>
          <div className="flex items-center gap-2">
            <Clock />
            <NotificationBell />
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{initials}</span>
          </div>
        </div>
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

/** Today's date and time in a small pill, with a green "live" dot. Updates every 30 seconds. */
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <span className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-panel/70 px-3 text-xs text-soft">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
      {now.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}
      <span className="font-semibold text-text tabular-nums">{now.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}</span>
    </span>
  )
}

/** One small line icon per menu item (matched by the page address). Simple shapes, no icon library needed. */
const NAV_ICONS: Record<string, string> = {
  '/app': 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  '/app/my-work': 'M4 8h16v12H4ZM9 8V5h6v3M4 13h16',
  '/app/tasks': 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  '/app/requests': 'M4 5h16v11H8l-4 4ZM8 9h8M8 12h5',
  '/app/calendar': 'M4 6h16v15H4ZM4 10h16M8 3v5M16 3v5',
  '/app/tickets': 'M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3ZM14 4v12',
  '/app/clients': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6',
  '/app/projects': 'M3 7h7l2 2h9v11H3ZM3 7V4h7l2 3',
  '/app/websites': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  '/app/logins': 'M6 11h12v10H6ZM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  '/app/pipeline': 'M3 4h18l-7 8v6l-4 2v-8Z',
  '/app/finance': 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6',
  '/app/vendors': 'M3 9 5 4h14l2 5M3 9h18v11H3ZM9 20v-6h6v6',
  '/app/reports': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  '/app/study': 'M2 8l10-5 10 5-10 5ZM6 10v6c3 2 9 2 12 0v-6',
  '/app/study/library': 'M4 4h5v16H4ZM9 4h5v16H9ZM15 5l4-1 3 15-4 1Z',
  '/app/announcements': 'M3 10v4h4l6 5V5L7 10ZM17 8a5 5 0 0 1 0 8',
  '/app/knowledge': 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2ZM4 19V5M9 8h7',
  '/app/compliance': 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6ZM8.5 12l2.5 2.5 4.5-5',
  '/app/tools': 'M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2Z',
  '/app/hr': 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  '/app/team': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.5-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.4-2.6a7 7 0 0 0 2-1.2l2.5 1 2-3.4-2-1.6a7 7 0 0 0 .1-1.2Z',
  '/app/activity': 'M3 12h4l3-8 4 16 3-8h4',
}

function NavIcon({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={NAV_ICONS[path] ?? 'M12 12h.01'} />
    </svg>
  )
}

/** Small inline icons for the phone header, bottom bar and sign-out button. */
function MobileIcon({ name }: { name: 'home' | 'tasks' | 'calendar' | 'menu' | 'close' | 'signout' }) {
  const paths = {
    home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
    tasks: 'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2',
    calendar: 'M3 7h18v14H3ZM3 11h18M7 3v6M17 3v6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'm6 6 12 12M18 6 6 18',
    signout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  }
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
