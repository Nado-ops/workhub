import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { canDo, useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import type { Permission, Profile, Role } from '../lib/types'
import NotificationBell from '../components/NotificationBell'

/* ------------------------------------------------------------------
   The menu. Top-level links first, then groups that fold open
   (like "Money → Finance, Billing, Reports" in the reference design).
   ------------------------------------------------------------------ */

interface Item {
  to: string
  label: string
  staffLabel?: string
  roles: Role[] // who sees this menu item
  perm?: Permission // …and, for staff, which custom-role power they need
  icon: IconName
  badge?: BadgeKey // which live count to show in the amber bubble
}

interface Group {
  key: string
  label: string
  icon: IconName
  items: Item[]
}

type BadgeKey = 'tickets' | 'tasks' | 'events'
const TEAM: Role[] = ['admin', 'staff']

const TOP: Item[] = [
  { to: '/app', label: 'Overview', roles: TEAM, icon: 'home' },
  { to: '/app/calendar', label: 'Calendar', roles: TEAM, icon: 'calendar', badge: 'events' },
  { to: '/app/my-work', label: 'My work', roles: TEAM, icon: 'inbox', badge: 'tasks' },
]

const GROUPS: Group[] = [
  {
    key: 'service', label: 'Service', icon: 'ticket', items: [
      { to: '/app/tickets', label: 'Support tickets', roles: TEAM, icon: 'ticket', badge: 'tickets' },
      { to: '/app/tasks', label: 'Tasks', roles: TEAM, icon: 'tasks' },
      { to: '/app/requests', label: 'Requests', roles: TEAM, icon: 'requests' },
    ],
  },
  {
    key: 'clients', label: 'Clients', icon: 'people', items: [
      { to: '/app/clients', label: 'Clients', roles: TEAM, icon: 'people' },
      { to: '/app/projects', label: 'Projects', roles: TEAM, icon: 'folder' },
      { to: '/app/pipeline', label: 'CRM pipeline', roles: TEAM, icon: 'funnel' },
      { to: '/app/websites', label: 'Websites', roles: TEAM, icon: 'globe' },
      { to: '/app/logins', label: 'Logins vault', roles: TEAM, icon: 'lock' },
    ],
  },
  {
    key: 'money', label: 'Money', icon: 'dollar', items: [
      { to: '/app/finance', label: 'Finance', roles: TEAM, perm: 'finance', icon: 'dollar' },
      { to: '/app/vendors', label: 'Vendors', roles: TEAM, perm: 'finance', icon: 'store' },
      { to: '/app/reports', label: 'Reports', roles: TEAM, icon: 'chart' },
    ],
  },
  {
    key: 'workspace', label: 'Workspace', icon: 'check', items: [
      { to: '/app/announcements', label: 'Announcements', roles: TEAM, icon: 'megaphone' },
      { to: '/app/knowledge', label: 'Knowledge base', roles: TEAM, icon: 'book' },
      { to: '/app/compliance', label: 'Compliance', roles: TEAM, icon: 'shield' },
      { to: '/app/tools', label: 'Tools', roles: TEAM, icon: 'wrench' },
      { to: '/app/study', label: 'Study reminders', roles: ['admin'], icon: 'cap' },
      { to: '/app/study/library', label: 'Study library', roles: ['admin'], icon: 'library' },
    ],
  },
  {
    key: 'system', label: 'System', icon: 'sliders', items: [
      { to: '/app/hr', label: 'HR & people', staffLabel: 'My HR', roles: TEAM, icon: 'person' },
      { to: '/app/team', label: 'Team & settings', roles: ['admin'], icon: 'gear' },
      { to: '/app/activity', label: 'Activity log', roles: ['admin'], icon: 'pulse' },
    ],
  },
]

/** Is this menu link the page we're on? "/app" and "/app/study" must match exactly. */
function matches(to: string, pathname: string) {
  if (to === '/app' || to === '/app/study') return pathname === to
  return pathname === to || pathname.startsWith(to + '/')
}

/** Live numbers for the amber bubbles: open tickets, my open tasks, calendar events today. */
function useBadges(profile: Profile | null, pathname: string) {
  const [counts, setCounts] = useState<Record<BadgeKey, number>>({ tickets: 0, tasks: 0, events: 0 })
  useEffect(() => {
    if (!profile) return
    let alive = true
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const end = new Date(start); end.setDate(end.getDate() + 1)

    let tickets = supabase.from('tickets').select('id', { count: 'exact', head: true }).not('status', 'in', '(resolved,closed)')
    if (profile.role !== 'admin') tickets = tickets.eq('assignee_id', profile.id) // staff: their own
    const tasks = supabase.from('tasks').select('id', { count: 'exact', head: true }).neq('status', 'done').eq('assignee_id', profile.id)
    const events = supabase.from('events').select('id', { count: 'exact', head: true })
      .gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString())

    Promise.all([tickets, tasks, events]).then(([t, k, e]) => {
      if (alive) setCounts({ tickets: t.count ?? 0, tasks: k.count ?? 0, events: e.count ?? 0 })
    })
    return () => { alive = false }
  }, [profile, pathname]) // re-count when you move between pages
  return counts
}

/* ------------------------------------------------------------------
   The admin & staff shell
   ------------------------------------------------------------------ */

export default function AdminLayout() {
  const { profile, signOut } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const role = profile?.role ?? 'staff'
  const badges = useBadges(profile, pathname)

  // Phone: the menu slides in from the left. Desktop: it can fold away to just the white rail.
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const menuOpen = menuPath === pathname
  const closeMenu = () => setMenuPath(null)
  const [folded, setFolded] = useState(() => {
    try { return localStorage.getItem('wh-menu-folded') === '1' } catch { return false }
  })
  const toggleFold = () => setFolded((f) => {
    try { localStorage.setItem('wh-menu-folded', f ? '0' : '1') } catch { /* storage unavailable */ }
    return !f
  })
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuPath(null)
      // Ctrl+K / ⌘K opens the search, like in the reference design.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const allowed = useCallback(
    (i: Item) => i.roles.includes(role) && (!i.perm || canDo(profile, i.perm)),
    [role, profile],
  )
  const top = TOP.filter(allowed)
  const groups = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length > 0),
    [allowed],
  )
  const flat = useMemo(() => [...top, ...groups.flatMap((g) => g.items)], [top, groups])
  const labelOf = (i: Item) => (role === 'staff' && i.staffLabel && !canDo(profile, 'hr') ? i.staffLabel : i.label)

  // The group holding the page we're on is always open; others open when you click them.
  const activeGroup = groups.find((g) => g.items.some((i) => matches(i.to, pathname)))?.key
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const isOpen = (key: string) => opened[key] ?? key === activeGroup
  useEffect(() => {
    if (activeGroup) setOpened((o) => ({ ...o, [activeGroup]: true }))
  }, [activeGroup])

  // Where you are, for the breadcrumb: "Work Hub › Money › Finance".
  const currentItem = flat.filter((i) => matches(i.to, pathname)).sort((a, b) => b.to.length - a.to.length)[0]
  const currentGroup = groups.find((g) => currentItem && g.items.includes(currentItem))

  const initials = (profile?.full_name || profile?.email || '?')
    .split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

  /* ---------- The sliding white notch ----------
     It sits behind the menu and glides to the item for the page you're on
     (or to the group header, when the page lives inside a group). */
  const list = useRef<HTMLDivElement>(null)
  const [notch, setNotch] = useState<{ top: number; height: number } | null>(null)
  const measure = useCallback(() => {
    const box = list.current
    const target = box?.querySelector<HTMLElement>('[data-notch="on"]')
    if (!box || !target) { setNotch(null); return }
    setNotch({ top: target.offsetTop, height: target.offsetHeight })
  }, [])
  useLayoutEffect(measure, [measure, pathname, opened, folded, menuOpen, groups])
  useEffect(() => {
    // Groups fold open with an animation, so keep following the item while things move.
    const box = list.current
    if (!box) return
    const ro = new ResizeObserver(measure)
    Array.from(box.children).forEach((c) => ro.observe(c))
    return () => ro.disconnect()
  }, [measure, groups])
  useEffect(() => {
    list.current?.querySelector('[data-notch="on"]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname, menuOpen])

  const badge = (n: number, dark = false) =>
    n > 0 ? (
      <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${dark ? 'bg-sidebar-active-text text-sidebar-active' : 'bg-badge text-badge-ink shadow-[0_2px_8px_-2px_rgba(244,170,76,0.7)]'}`}>
        {n > 99 ? '99+' : n}
      </span>
    ) : null

  const rail = (
    // The white rail down the right of the panel, with quick actions (like the reference's coloured squares).
    <div className="relative z-10 flex w-[58px] shrink-0 flex-col items-center gap-2.5 rounded-r-[30px] bg-rail py-4">
      {folded && (
        <button type="button" onClick={toggleFold} aria-label="Open the menu" title="Open the menu"
          className="hidden size-10 cursor-pointer place-items-center rounded-xl bg-rail-btn text-rail-ink hover:brightness-95 md:grid">
          <Icon name="chevronRight" />
        </button>
      )}
      <RailButton to="/app/tickets" label="Support tickets" icon="ticket" strong />
      {canDo(profile, 'finance') && <RailButton to="/app/finance" label="Finance" icon="dollar" />}
      <RailButton to="/app/tasks" label="Tasks" icon="plus" />
      <RailButton to="/app/reports" label="Reports" icon="download" />
    </div>
  )

  return (
    <div className="relative isolate flex min-h-screen flex-wrap items-start max-md:content-start">
      <Sparkles />

      {/* Phone header */}
      <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-white/10 bg-ink/70 px-4 py-2 backdrop-blur-xl md:hidden">
        <button type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="grid size-11 place-items-center rounded-full text-soft hover:bg-hover"><Icon name="menu" size={22} /></button>
        <NavLink to="/app" end className="font-display text-2xl text-text no-underline">Work Hub</NavLink>
        <NotificationBell />
      </header>
      {menuOpen && <button type="button" aria-label="Close navigation backdrop" onClick={closeMenu} className="fixed inset-0 z-40 bg-ink/70 backdrop-blur-sm md:hidden" />}

      {/* The side panel: glossy plum column + white rail. Floats with a gap on desktop and stays put while you scroll. */}
      <nav id="workhub-menu" aria-label="Main"
        className={`${menuOpen ? 'flex' : 'hidden'} fixed inset-y-2 left-2 z-50 w-[min(88%,340px)] overflow-hidden rounded-[30px] border border-white/10 md:sticky md:top-3 md:z-10 md:m-3 md:mr-0 md:flex md:h-[calc(100dvh-1.5rem)] ${folded ? 'md:w-[58px]' : 'md:w-[300px]'}`}>
        <div className={`ks-panel relative flex min-w-0 flex-1 flex-col py-3 pl-3 ${folded ? 'md:hidden' : ''}`}>
          {/* Brand card */}
          <div className="mr-3 flex items-center gap-3 rounded-full py-1 pl-1">
            <span className="ks-pill grid size-12 shrink-0 place-items-center rounded-full">
              <img src="/logo-mark-light-sm.png" alt="" className="h-6 w-auto" />
            </span>
            <NavLink to="/app" end onClick={closeMenu} className="min-w-0 flex-1 no-underline text-text">
              <span className="block truncate text-[15px] font-bold">Work Hub</span>
              <span className="block truncate text-xs text-soft/80">Small steps. Real progress.</span>
            </NavLink>
            <button type="button" onClick={() => (menuOpen ? closeMenu() : toggleFold())} aria-label="Fold the menu away" title="Fold the menu away"
              className="ks-pill grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-soft hover:text-text">
              <Icon name="chevronLeft" size={14} />
            </button>
          </div>

          {/* Search everything */}
          <button type="button" onClick={() => setPaletteOpen(true)}
            className="ks-pill mt-3 mr-3 flex h-11 cursor-pointer items-center gap-3 rounded-full px-4 text-left text-sm text-muted">
            <Icon name="search" size={16} />
            <span className="flex-1 truncate">Search everything</span>
            <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-soft">⌘K</kbd>
          </button>

          {/* Links. The notch lives in here and slides behind them. */}
          <div ref={list} className="nav-scroll relative mt-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overflow-x-hidden py-6 pr-0">
            {notch && <span aria-hidden="true" className="ks-notch left-0" style={{ top: notch.top, height: notch.height }} />}

            {top.map((i) => {
              const active = matches(i.to, pathname)
              return (
                <NavLink key={i.to} to={i.to} end={i.to === '/app'} onClick={closeMenu} data-notch={active ? 'on' : undefined}
                  className={`ks-pill relative z-10 mr-3 flex min-h-12 items-center gap-3.5 rounded-full px-4 text-[15px] font-semibold no-underline ${active ? 'mr-0 rounded-r-none' : 'text-text'}`}>
                  <Icon name={i.icon} />
                  <span className="flex-1 truncate">{labelOf(i)}</span>
                  {i.badge && badge(badges[i.badge], active)}
                </NavLink>
              )
            })}

            {groups.map((g) => {
              const holdsPage = g.key === activeGroup
              const open = isOpen(g.key)
              const sum = g.items.reduce((n, i) => n + (i.badge ? badges[i.badge] : 0), 0)
              return (
                <div key={g.key} className="flex flex-col">
                  <button type="button" onClick={() => setOpened((o) => ({ ...o, [g.key]: !open }))} aria-expanded={open}
                    data-notch={holdsPage ? 'on' : undefined}
                    className={`ks-pill relative z-10 flex min-h-12 cursor-pointer items-center gap-3.5 rounded-full px-4 text-left text-[15px] font-semibold ${holdsPage ? 'mr-0 rounded-r-none' : 'mr-3 text-text'}`}>
                    <Icon name={g.icon} />
                    <span className="flex-1 truncate">{g.label}</span>
                    {badge(sum, holdsPage)}
                    <span className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`}><Icon name="chevronDown" size={14} /></span>
                  </button>
                  {/* Sub-pages hang off a thin line with a dot each; the current one glows pink. */}
                  <div className="ks-fold" data-open={open}>
                    <div>
                      <div className="relative mt-1.5 mr-3 ml-5 flex flex-col gap-0.5 pb-1 pl-4">
                        <span aria-hidden="true" className="absolute top-2 bottom-3 left-[3px] w-px bg-white/15" />
                        {g.items.map((i) => {
                          const here = matches(i.to, pathname)
                          return (
                            <NavLink key={i.to} to={i.to} end={i.to === '/app/study'} onClick={closeMenu} tabIndex={open ? 0 : -1}
                              className={`relative flex min-h-10 items-center rounded-full px-3 text-sm no-underline transition-colors ${here ? 'bg-white/[0.07] font-semibold text-text' : 'text-muted hover:text-text'}`}>
                              <span aria-hidden="true" className={`absolute -left-[16px] size-[7px] rounded-full ${here ? 'bg-accent shadow-[0_0_10px_2px_var(--color-accent)]' : 'bg-white/25'}`} />
                              <span className="flex-1 truncate">{labelOf(i)}</span>
                              {i.badge && badge(badges[i.badge])}
                            </NavLink>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* You: a ring with your initials, your role, and a gold sign-out pill. */}
          <div className="ks-pill mt-2 mr-3 flex shrink-0 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-1.5">
            <span aria-hidden="true" className="relative grid size-11 shrink-0 place-items-center rounded-full" style={{ background: 'conic-gradient(var(--color-gold) 0 70%, rgba(255,255,255,0.12) 70% 100%)' }}>
              <span className="grid size-9 place-items-center rounded-full bg-sidebar text-xs font-bold text-gold">{initials}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{profile?.full_name || profile?.email}</p>
              <p className="truncate text-[11px] text-soft/75 capitalize">{role}{role === 'staff' && profile?.custom_role ? ` · ${profile.custom_role.name}` : ''}</p>
            </div>
            <button type="button" onClick={signOut} className="h-8 shrink-0 cursor-pointer rounded-full bg-gradient-to-b from-[#F8D57A] to-gold px-3 text-xs font-bold text-badge-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] hover:brightness-105">
              Sign out
            </button>
          </div>
        </div>
        {rail}
      </nav>

      <main data-shell className="relative z-10 min-w-0 w-full flex-[999_1_560px] p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:w-auto md:px-8 md:pt-4 md:pb-10">
        {/* Desktop top bar: where you are, search, date and time, shortcuts, notifications, you. */}
        <div className="mb-7 hidden items-center gap-4 md:flex">
          <p className="flex min-w-0 shrink-0 items-center gap-2 text-xs text-muted">
            <span>Work Hub</span>
            {currentGroup && <><Icon name="chevronRight" size={11} /><span>{currentGroup.label}</span></>}
            {currentItem && currentItem.to !== '/app' && <><Icon name="chevronRight" size={11} /><span className="font-semibold text-text">{labelOf(currentItem)}</span></>}
            {currentItem?.to === '/app' && <><Icon name="chevronRight" size={11} /><span className="font-semibold text-text">Overview</span></>}
          </p>
          <button type="button" onClick={() => setPaletteOpen(true)}
            className="mx-auto flex h-11 w-full max-w-[520px] cursor-pointer items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] px-4 text-left text-sm text-muted shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md hover:bg-white/[0.07]">
            <Icon name="search" size={16} />
            <span className="flex-1 truncate">Search pages, tickets, clients…</span>
            <kbd className="rounded-md border border-white/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-soft">⌘K</kbd>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <Clock />
            <NavLink to="/app/calendar" aria-label="Calendar" title="Calendar"
              className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-soft no-underline hover:text-text"><Icon name="calendar" size={17} /></NavLink>
            <button type="button" onClick={() => navigate('/app/tasks')} aria-label="Tasks" title="Tasks"
              className="grid size-10 cursor-pointer place-items-center rounded-full bg-gradient-to-b from-[#F8B2DD] to-accent text-accent-ink shadow-[0_6px_18px_-6px_var(--color-accent)]"><Icon name="sparkle" size={17} /></button>
            <NotificationBell />
            <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-gradient-to-b from-[#F8B2DD] to-accent text-xs font-bold text-accent-ink">{initials}</span>
          </div>
        </div>
        {/* key = page address, so each page plays the fade-in when you arrive. */}
        <div key={pathname} className="page-in">
          <Outlet />
        </div>
      </main>

      {/* Phone bottom bar */}
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/10 bg-ink/75 px-2 pt-1 pb-[calc(.25rem+env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden">
        {([['/app', 'Home', 'home'], ['/app/tasks', 'Tasks', 'tasks'], ['/app/calendar', 'Calendar', 'calendar']] as const).map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/app'} onClick={closeMenu}
            className={({ isActive }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs no-underline ${isActive ? 'font-semibold text-accent-text' : 'text-muted'}`}>
            <Icon name={icon} size={22} />
            {label}
          </NavLink>
        ))}
        <button type="button" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs text-muted"><Icon name="menu" size={22} />More</button>
      </nav>

      {paletteOpen && <Palette items={flat} labelOf={labelOf} onClose={() => setPaletteOpen(false)} onGo={(to) => { setPaletteOpen(false); closeMenu(); navigate(to) }} />}
    </div>
  )
}

/* ------------------------------------------------------------------
   Small pieces
   ------------------------------------------------------------------ */

/** A square button on the white rail. The first one is the glossy magenta one. */
function RailButton({ to, label, icon, strong }: { to: string; label: string; icon: IconName; strong?: boolean }) {
  return (
    <NavLink to={to} aria-label={label} title={label}
      className={`grid size-10 place-items-center rounded-xl no-underline transition-transform hover:-translate-y-0.5 ${strong
        ? 'bg-gradient-to-b from-[#E2639F] to-accent-2 text-white shadow-[0_8px_18px_-6px_var(--color-accent-2),inset_0_1px_0_rgba(255,255,255,0.35)]'
        : 'bg-rail-btn text-rail-ink'}`}>
      <Icon name={icon} size={17} />
    </NavLink>
  )
}

/** Today's date and time in a glass pill, with a green "live" dot. Updates every 30 seconds. */
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <span className="hidden h-10 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 text-xs text-muted backdrop-blur-md lg:inline-flex">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-success shadow-[0_0_8px_var(--color-success)]" />
      {now.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}
      <span className="font-semibold text-text tabular-nums">{now.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}</span>
    </span>
  )
}

/** Tiny stars twinkling in the background. Positions are fixed (not random) so they don't jump between pages. */
function Sparkles() {
  const stars = useMemo(() => Array.from({ length: 46 }, (_, i) => {
    const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1 // repeatable "random"
    return { left: r(1) * 100, top: r(2) * 100, size: 1 + r(3) * 1.6, delay: r(4) * 6, dur: 3 + r(5) * 5 }
  }), [])
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {stars.map((s, i) => (
        <span key={i} className="ks-spark" style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }} />
      ))}
    </div>
  )
}

/** Search box (⌘K): type part of a page name, use the arrow keys, press Enter to go there. */
function Palette({ items, labelOf, onClose, onGo }: { items: Item[]; labelOf: (i: Item) => string; onClose: () => void; onGo: (to: string) => void }) {
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(0)
  const found = items.filter((i) => labelOf(i).toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-[60] grid place-items-start justify-center bg-ink/60 px-4 pt-[12vh] backdrop-blur-sm" onClick={onClose}>
      <div className="card w-full max-w-lg overflow-hidden p-0" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Icon name="search" size={16} />
          <input autoFocus value={q} placeholder="Search pages…" aria-label="Search pages"
            onChange={(e) => { setQ(e.target.value); setPick(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, found.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)) }
              if (e.key === 'Enter' && found[pick]) onGo(found[pick].to)
              if (e.key === 'Escape') onClose()
            }}
            className="h-14 flex-1 bg-transparent text-[15px] text-text outline-none placeholder:text-muted" />
          <kbd className="rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {found.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No page called “{q}”.</li>}
          {found.map((i, n) => (
            <li key={i.to}>
              <button type="button" onMouseEnter={() => setPick(n)} onClick={() => onGo(i.to)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-full px-3 py-2.5 text-left text-sm ${n === pick ? 'bg-white/[0.08] text-text' : 'text-soft'}`}>
                <Icon name={i.icon} size={16} />
                {labelOf(i)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/* One set of simple line icons, so the app needs no icon library. */
const ICONS = {
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  calendar: 'M4 6h16v15H4ZM4 10h16M8 3v5M16 3v5',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6Z',
  ticket: 'M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3ZM14 4v12',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  requests: 'M4 5h16v11H8l-4 4ZM8 9h8M8 12h5',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6',
  person: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  folder: 'M3 7h7l2 2h9v11H3ZM3 7V4h7l2 3',
  funnel: 'M3 4h18l-7 8v6l-4 2v-8Z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  lock: 'M6 11h12v10H6ZM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  dollar: 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6',
  store: 'M3 9 5 4h14l2 5M3 9h18v11H3ZM9 20v-6h6v6',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  check: 'M4 4h16v16H4ZM8 12l3 3 5-6',
  megaphone: 'M3 10v4h4l6 5V5L7 10ZM17 8a5 5 0 0 1 0 8',
  book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2ZM4 19V5M9 8h7',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6ZM8.5 12l2.5 2.5 4.5-5',
  wrench: 'M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2Z',
  cap: 'M2 8l10-5 10 5-10 5ZM6 10v6c3 2 9 2 12 0v-6',
  library: 'M4 4h5v16H4ZM9 4h5v16H9ZM15 5l4-1 3 15-4 1Z',
  sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.5-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.4-2.6a7 7 0 0 0 2-1.2l2.5 1 2-3.4-2-1.6a7 7 0 0 0 .1-1.2Z',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8l1.5 2.5L16 12l-2.5 1.5L12 16l-1.5-2.5L8 12l2.5-1.5Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
} as const
type IconName = keyof typeof ICONS

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={ICONS[name]} />
    </svg>
  )
}
