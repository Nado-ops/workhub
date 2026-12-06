import { useEffect, useRef } from 'react'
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
  // If the menu has to scroll, keep the page you're on in view.
  useEffect(() => {
    links.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname])
  const role = profile?.role ?? 'staff'
  const visible = (items: Item[]) => items.filter((i) => i.roles.includes(role) && (!i.perm || canDo(profile, i.perm)))

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex rounded-lg px-2.5 py-1.5 text-sm no-underline ${isActive ? 'bg-sidebar-active font-medium text-text shadow-sm' : 'text-soft hover:bg-hover hover:text-text'}`

  return (
    // Apple-style shell: a grey side menu flush on the left (like Finder or Mail), the page on the right.
    <div className="flex min-h-screen flex-wrap items-start">
      {/* On wider screens the menu stays put while the page scrolls. It is never taller than the window:
          the logo and your name stay pinned, and only the links scroll if they don't fit. */}
      <nav aria-label="Main" className="flex w-full flex-col border-b border-line bg-sidebar p-3 md:sticky md:top-0 md:h-dvh md:w-60 md:border-r md:border-b-0">
        <div className="mb-3 flex items-center justify-between gap-2 px-2 pt-1">
          <NavLink to="/app" end className="no-underline text-text">
            {/* Dark-text logo on the light menu, light logo in dark mode */}
            <img src="/logo-wordmark.png" alt="Work Hub" className="h-8 w-auto dark:hidden" />
            <img src="/logo-wordmark-light.png" alt="Work Hub" className="hidden h-8 w-auto dark:block" />
          </NavLink>
          <NotificationBell />
        </div>

        <div ref={links} className="nav-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
        <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-muted">Main</p>
        {visible(MAIN).map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === '/app' || i.to === '/app/study'} className={link}>
            {i.label}
          </NavLink>
        ))}

        <p className="px-2.5 pt-4 pb-1 text-[11px] font-semibold text-muted">Workspace</p>
        {visible(WORKSPACE).map((i) => (
          <NavLink key={i.to} to={i.to} className={link}>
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

      <main className="min-w-0 flex-[999_1_560px] p-4 md:px-8 md:py-7">
        <Outlet />
      </main>
    </div>
  )
}
