import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { canDo, useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { listClients } from '../lib/clients'
import type { Permission, Profile, Role } from '../lib/types'
import NotificationBell from '../components/NotificationBell'
import {
  Activity, Archive, BookOpen, CalendarDays, ChartColumn, ChevronDown, ChevronLeft, ChevronRight, FolderKanban, Funnel,
  Globe, GraduationCap, House, Inbox, Library, ListChecks, LockKeyhole, Megaphone, Menu, MessageSquareText, MessageSquareWarning, LogOut, Pin, PinOff, Presentation,
  ReceiptText, Scale, Search, Settings, ShieldCheck, SlidersHorizontal, SquareCheckBig, Store, Ticket, UserRound,
  Users, Wallet, Wrench, type LucideIcon,
} from 'lucide-react'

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

// Clients and Projects sit at the top, always visible: they're where all the work hangs together.
const TOP: Item[] = [
  { to: '/app', label: 'Overview', roles: TEAM, icon: 'home' },
  { to: '/app/my-work', label: 'My work', roles: TEAM, icon: 'inbox', badge: 'tasks' },
  { to: '/app/calendar', label: 'Calendar', roles: TEAM, icon: 'calendar', badge: 'events' },
  { to: '/app/clients', label: 'Clients', roles: TEAM, icon: 'people' },
  { to: '/app/projects', label: 'Projects', roles: TEAM, icon: 'folder' },
]

const GROUPS: Group[] = [
  {
    key: 'support', label: 'Support', icon: 'ticket', items: [
      { to: '/app/tickets', label: 'Support tickets', roles: TEAM, icon: 'ticket', badge: 'tickets' },
      { to: '/app/tickets?view=closed', label: 'Closed tickets', roles: TEAM, icon: 'archive' },
      { to: '/app/tasks', label: 'Tasks', roles: TEAM, icon: 'tasks' },
      { to: '/app/requests', label: 'Requests', roles: TEAM, icon: 'requests' },
    ],
  },
  {
    key: 'business', label: 'Business', icon: 'dollar', items: [
      { to: '/app/pipeline', label: 'CRM pipeline', roles: TEAM, icon: 'funnel' },
      { to: '/app/finance', label: 'Finance', roles: TEAM, perm: 'finance', icon: 'receipt' },
      { to: '/app/vendors', label: 'Vendors', roles: TEAM, perm: 'finance', icon: 'store' },
      { to: '/app/reports', label: 'Reports', roles: TEAM, icon: 'chart' },
    ],
  },
  {
    key: 'resources', label: 'Resources', icon: 'book', items: [
      { to: '/app/websites', label: 'Websites', roles: TEAM, icon: 'globe' },
      { to: '/app/logins', label: 'Logins vault', roles: TEAM, icon: 'lock' },
      { to: '/app/knowledge', label: 'Knowledge base', roles: TEAM, icon: 'book' },
      { to: '/app/course-design', label: 'Course design', roles: TEAM, icon: 'course' },
      { to: '/app/tools', label: 'Tools', roles: TEAM, icon: 'wrench' },
    ],
  },
  {
    key: 'team', label: 'Team', icon: 'person', items: [
      { to: '/app/hr', label: 'HR & people', staffLabel: 'My HR', roles: TEAM, icon: 'person' },
      { to: '/app/leave-rules', label: 'Leave rules', roles: TEAM, icon: 'scale' },
      { to: '/app/grievances', label: 'Grievances', roles: TEAM, icon: 'grievance' },
      { to: '/app/announcements', label: 'Announcements', roles: TEAM, icon: 'megaphone' },
      { to: '/app/compliance', label: 'Compliance', roles: TEAM, icon: 'shield' },
    ],
  },
  {
    key: 'study', label: 'Study', icon: 'cap', items: [
      { to: '/app/study', label: 'Study reminders', roles: ['admin'], icon: 'cap' },
      { to: '/app/study/library', label: 'Study library', roles: ['admin'], icon: 'library' },
    ],
  },
  {
    key: 'settings', label: 'Settings', icon: 'sliders', items: [
      { to: '/app/team', label: 'Team & settings', roles: ['admin'], icon: 'gear' },
      { to: '/app/activity', label: 'Activity log', roles: ['admin'], icon: 'pulse' },
    ],
  },
]

/** Is this menu link the page we're on? "/app" and "/app/study" must match exactly. */
function matches(to: string, pathname: string, search = '') {
  // Links with a ?query (like Closed tickets) match only when the address has that same query.
  const [path, query] = to.split('?')
  if (query) return pathname === path && new URLSearchParams(search).toString() === new URLSearchParams(query).toString()
  if (to === '/app' || to === '/app/study') return pathname === to
  if (to === '/app/tickets' && new URLSearchParams(search).get('view') === 'closed' && pathname === to) return false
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
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const role = profile?.role ?? 'staff'
  const badges = useBadges(profile, pathname)

  // Phone: the menu slides in from the left. Desktop: a slim strip of icons that opens while you
  // point at it (or tab into it), on top of the page. "Keep open" pins it.
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const menuOpen = menuPath === pathname
  const closeMenu = () => setMenuPath(null)
  const [peek, setPeek] = useState(false)
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem('wh-menu-pinned') === '1' } catch { return false }
  })
  const togglePin = () => {
    try { localStorage.setItem('wh-menu-pinned', pinned ? '0' : '1') } catch { /* storage unavailable */ }
    setPinned(!pinned)
    if (pinned) setPeek(false)
  }
  const wide = menuOpen || pinned || peek // are the names showing, or just the icons?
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

  // One group is open at a time, so the menu stays short. It starts on the group of the page you're on.
  const activeGroup = groups.find((g) => g.items.some((i) => matches(i.to, pathname, search)))?.key
  const [picked, setPicked] = useState<{ on: string | undefined; key: string | null }>({ on: activeGroup, key: activeGroup ?? null })
  const openGroup = picked.on === activeGroup ? picked.key : activeGroup ?? null
  // Where you are, for the breadcrumb: "Work Hub › Money › Finance".
  const currentItem = flat.filter((i) => matches(i.to, pathname, search)).sort((a, b) => b.to.length - a.to.length)[0]
  const currentGroup = groups.find((g) => currentItem && g.items.includes(currentItem))

  // Back = the page you came from. Opened from a link or a new tab? Then the list this page belongs to, else Overview.
  const goBack = () => {
    const cameFromHere = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
    if (cameFromHere) navigate(-1)
    else navigate(currentItem && currentItem.to !== pathname ? currentItem.to : '/app')
  }

  const initials = (profile?.full_name || profile?.email || '?')
    .split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

  // The count next to a name, or a small dot on the icon while the menu is slim
  const badge = (n: number) =>
    n === 0 ? null : wide
      ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-badge px-1.5 text-[11px] font-bold text-badge-ink tabular-nums">{n > 99 ? '99+' : n}</span>
      : <span className="absolute top-2 right-2.5 size-2 rounded-full bg-badge"><span className="sr-only">{n} open</span></span>
  const row = 'relative flex h-11 w-full shrink-0 cursor-pointer items-center gap-3.5 rounded-xl px-[15px] text-left text-sm no-underline transition-colors md:h-10'
  const tone = (on: boolean) => (on ? 'bg-white/[0.07] font-semibold text-text [&>svg]:text-accent' : 'text-soft hover:bg-white/[0.05] hover:text-text')
  // Height of the slim menu: search, links and groups are 42px each; the logo, your initials and the line take the rest
  const slimHeight = (1 + top.length + groups.length) * 42 + 135
  const name = `min-w-0 flex-1 truncate transition-opacity duration-150 ${wide ? '' : 'md:opacity-0'}`

  return (
    <div className="relative isolate flex items-start max-md:min-h-screen max-md:flex-col md:h-dvh md:overflow-hidden">
      <Sparkles />

      {/* Phone header */}
      <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-white/10 bg-ink/70 px-4 py-2 backdrop-blur-xl md:hidden">
        <div className="flex w-[88px] items-center">
        <button type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workhub-menu" onClick={() => setMenuPath(pathname)} className="grid size-11 place-items-center rounded-full text-soft hover:bg-hover"><Icon name="menu" size={22} /></button>
        {pathname !== '/app' && <button type="button" aria-label="Back" onClick={goBack} className="grid size-11 place-items-center rounded-full text-soft hover:bg-hover"><Icon name="chevronLeft" size={22} /></button>}
        </div>
        <NavLink to="/app" end className="font-display text-2xl text-text no-underline">Work Hub</NavLink>
        <div className="flex w-[88px] justify-end"><NotificationBell /></div>
      </header>
      {menuOpen && <button type="button" aria-label="Close navigation backdrop" onClick={closeMenu} className="fixed inset-0 z-40 bg-ink/70 backdrop-blur-sm md:hidden" />}

      {/* The side menu. The outer box keeps its place in the page; the inner one grows over the page when it opens. */}
      <div className={`z-50 md:relative md:m-3 md:mr-0 md:flex md:h-[calc(100dvh-1.5rem)] md:shrink-0 md:flex-col md:items-start ${pinned ? 'md:w-[248px]' : 'md:w-14'}`}>
        {/* Holds the slim menu in the middle of the screen. Opening a group makes the menu grow downwards, so what you
            clicked stays under the mouse; this space only gives way when the menu runs out of room. */}
        <span aria-hidden="true" className="hidden min-h-0 shrink md:block" style={{ flexBasis: `max(0px, calc((100% - ${slimHeight}px) / 2))` }} />
        <nav id="workhub-menu" aria-label="Main"
          onMouseEnter={() => setPeek(true)} onMouseLeave={() => setPeek(false)}
          onFocus={() => setPeek(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPeek(false) }}
          className={`${menuOpen ? 'flex' : 'hidden'} side-menu fixed inset-y-2 left-2 w-[min(86%,300px)] flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-panel md:relative md:inset-auto md:flex md:max-h-full md:shrink-0 ${wide ? 'md:w-[248px]' : 'md:w-14'} ${peek && !pinned ? 'md:shadow-[0_24px_48px_-20px_rgba(0,0,0,0.8)]' : ''}`}>
          <div className="flex h-14 shrink-0 items-center gap-3 pl-3.5">
            <NavLink to="/app" end onClick={closeMenu} aria-label="Work Hub home" className="flex min-w-0 flex-1 items-center gap-3 text-text no-underline">
              <span className="grid w-7 shrink-0 place-items-center"><img src="/logo-mark-light-sm.png" alt="" className="h-5 w-auto" /></span>
              <span className={`${name} text-[15px] font-bold`}>Work Hub</span>
            </NavLink>
            {wide && (
              <button type="button" onClick={menuOpen ? closeMenu : togglePin} aria-pressed={menuOpen ? undefined : pinned}
                aria-label={menuOpen ? 'Close the menu' : pinned ? 'Make the menu slim' : 'Keep the menu open'} title={menuOpen ? 'Close' : pinned ? 'Make the menu slim' : 'Keep open'}
                className="mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-white/[0.05] hover:text-text">
                <Icon name={menuOpen ? 'chevronLeft' : pinned ? 'unpin' : 'pin'} size={16} />
              </button>
            )}
          </div>

          <div className="side-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto px-1 pb-1">
            <button type="button" onClick={() => setPaletteOpen(true)} title={wide ? undefined : 'Search'} className={`${row} ${tone(false)}`}>
              <Icon name="search" /><span className={name}>Search</span>
              {wide && <kbd className="font-sans text-[11px] text-muted">⌘K</kbd>}
            </button>

            {top.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/app'} onClick={closeMenu} className={`${row} ${tone(matches(i.to, pathname, search))}`}>
                <Icon name={i.icon} /><span className={name}>{labelOf(i)}</span>
                {i.badge && badge(badges[i.badge])}
              </NavLink>
            ))}

            <span aria-hidden="true" className="mx-3 my-2 h-px shrink-0 bg-white/[0.07]" />

            {groups.map((g) => {
              const open = wide && openGroup === g.key
              const sum = g.items.reduce((n, i) => n + (i.badge ? badges[i.badge] : 0), 0)
              return (
                <div key={g.key} className="shrink-0">
                  <button type="button" aria-expanded={open} className={`${row} ${tone(g.key === activeGroup && !open)}`}
                    onClick={() => { setPeek(true); setPicked({ on: activeGroup, key: open ? null : g.key }) }}>
                    <Icon name={g.icon} /><span className={name}>{g.label}</span>
                    {!open && badge(sum)}
                    {wide && <span className={`text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}><Icon name="chevronDown" size={14} /></span>}
                  </button>
                  <div className="ks-fold" data-open={open} inert={!open}>
                    <div>
                      {g.items.map((i) => {
                        const here = matches(i.to, pathname, search)
                        return (
                          <NavLink key={i.to} to={i.to} end={i.to === '/app/study'} onClick={closeMenu}
                            className={`flex h-10 items-center gap-3 rounded-xl pr-[15px] pl-12 text-sm whitespace-nowrap no-underline transition-colors md:h-9 ${here ? 'font-semibold text-accent-text' : 'text-muted hover:text-text'}`}>
                            <span className="flex-1 truncate">{labelOf(i)}</span>
                            {i.badge && wide && badge(badges[i.badge])}
                          </NavLink>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* You, and sign out */}
          <div className="flex h-14 shrink-0 items-center gap-3 border-t border-white/[0.07] pl-3">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-[11px] font-bold text-accent-text">{initials}</span>
            {wide && (
              <>
                <div className="min-w-0 flex-1 whitespace-nowrap">
                  <p className="truncate text-sm font-semibold">{profile?.full_name || profile?.email}</p>
                  <p className="truncate text-[11px] text-muted capitalize">{role}{role === 'staff' && profile?.custom_role ? `, ${profile.custom_role.name}` : ''}</p>
                </div>
                <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-white/[0.05] hover:text-text"><Icon name="signOut" size={16} /></button>
              </>
            )}
          </div>
        </nav>
      </div>

      {/* Desktop: the menu and the top bar stay where they are; only the page underneath the top bar scrolls. */}
      <main data-shell className="relative z-10 flex w-full min-w-0 flex-col max-md:p-4 max-md:pb-[calc(5rem+env(safe-area-inset-bottom))] md:h-full md:flex-1">
        {/* Desktop top bar: where you are, search, date and time, shortcuts, notifications, you. */}
        <div className="relative z-20 hidden shrink-0 items-center gap-4 border-b border-white/[0.06] px-8 py-3 md:flex">
          {pathname !== '/app' && (
            <button type="button" onClick={goBack} className="-mr-1 flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] pr-4 pl-2.5 text-sm text-soft hover:bg-white/[0.07] hover:text-text">
              <Icon name="chevronLeft" size={16} />Back
            </button>
          )}
          <p className="flex min-w-0 shrink-0 items-center gap-2 text-xs text-muted">
            <span>Work Hub</span>
            {currentGroup && <><Icon name="chevronRight" size={11} /><span>{currentGroup.label}</span></>}
            {currentItem && currentItem.to !== '/app' && <><Icon name="chevronRight" size={11} /><span className="font-semibold text-text">{labelOf(currentItem)}</span></>}
            {currentItem?.to === '/app' && <><Icon name="chevronRight" size={11} /><span className="font-semibold text-text">Overview</span></>}
          </p>
          <button type="button" onClick={() => setPaletteOpen(true)}
            className="mx-auto flex h-11 w-full max-w-[520px] cursor-pointer items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] px-4 text-left text-sm text-muted shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md hover:bg-white/[0.07]">
            <Icon name="search" size={16} />
            <span className="flex-1 truncate">Find a client, project or page</span>
            <kbd className="rounded-md border border-white/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-soft">⌘K</kbd>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <Clock />
            <NavLink to="/app/calendar" aria-label="Calendar" title="Calendar"
              className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-soft no-underline hover:text-text"><Icon name="calendar" size={17} /></NavLink>
            <button type="button" onClick={() => navigate('/app/tasks')} aria-label="Tasks" title="Tasks"
              className="grid size-10 cursor-pointer place-items-center rounded-full bg-gradient-to-b from-accent-hi to-accent text-accent-ink shadow-[0_6px_16px_-8px_rgba(0,0,0,0.6)]"><Icon name="tasks" size={17} /></button>
            <NotificationBell />
            <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-gradient-to-b from-accent-hi to-accent text-xs font-bold text-accent-ink">{initials}</span>
          </div>
        </div>
        {/* key = page address, so each page plays the fade-in when you arrive. */}
        <div key={pathname} className="min-h-0 md:flex-1 md:overflow-y-auto md:px-8 md:pt-5 md:pb-10">
          <div className="page-in"><Outlet /></div>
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

/** Search box (⌘K): type part of a client, project or page name, use the arrow keys, press Enter to go there. */
function Palette({ items, labelOf, onClose, onGo }: { items: Item[]; labelOf: (i: Item) => string; onClose: () => void; onGo: (to: string) => void }) {
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(0)
  const [records, setRecords] = useState<{ to: string; label: string; hint: string; icon: IconName }[]>([])
  useEffect(() => {
    // The database only returns the clients and projects this person may see
    Promise.all([
      listClients(),
      supabase.from('projects').select('id, name, client:clients(name)').order('name'),
    ]).then(([c, p]) => setRecords([
      ...c.map((x) => ({ to: `/app/clients/${x.id}`, label: x.name, hint: 'Client', icon: 'people' as const })),
      ...((p.data ?? []) as unknown as { id: string; name: string; client: { name: string } | null }[])
        .map((x) => ({ to: `/app/projects/${x.id}`, label: x.name, hint: x.client ? `Project, ${x.client.name}` : 'Project', icon: 'folder' as const })),
    ]))
  }, [])

  const needle = q.trim().toLowerCase()
  const pages = items.map((i) => ({ to: i.to, label: labelOf(i), hint: '', icon: i.icon }))
  // Before you type: just the pages. After: clients and projects first.
  const found = needle ? [...records, ...pages].filter((r) => `${r.label} ${r.hint}`.toLowerCase().includes(needle)) : pages
  return (
    <div role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-[60] grid place-items-start justify-center bg-ink/60 px-4 pt-[12vh] backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Icon name="search" size={16} />
          <input autoFocus value={q} placeholder="Find a client, project or page" aria-label="Find a client, project or page"
            onChange={(e) => { setQ(e.target.value); setPick(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, found.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)) }
              if (e.key === 'Enter' && found[pick]) onGo(found[pick].to)
              if (e.key === 'Escape') onClose()
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-text outline-none placeholder:text-muted" />
          <kbd className="rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {found.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing called “{q}”.</li>}
          {found.map((r, n) => (
            <li key={r.to}>
              <button type="button" onMouseEnter={() => setPick(n)} onClick={() => onGo(r.to)}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm ${n === pick ? 'bg-white/[0.08] text-text' : 'text-soft'}`}>
                <Icon name={r.icon} size={16} />
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                {r.hint && <span className="shrink-0 text-xs text-muted">{r.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/* Menu and toolbar icons: Lucide (a professional, consistent line-icon set), thin strokes so it never looks toy-like. */
const ICONS = {
  course: Presentation,
  home: House,
  calendar: CalendarDays,
  inbox: Inbox,
  ticket: Ticket,
  tasks: ListChecks,
  requests: MessageSquareText,
  people: Users,
  person: UserRound,
  folder: FolderKanban,
  funnel: Funnel,
  globe: Globe,
  lock: LockKeyhole,
  dollar: Wallet,
  receipt: ReceiptText,
  store: Store,
  chart: ChartColumn,
  check: SquareCheckBig,
  megaphone: Megaphone,
  book: BookOpen,
  shield: ShieldCheck,
  wrench: Wrench,
  cap: GraduationCap,
  library: Library,
  sliders: SlidersHorizontal,
  gear: Settings,
  pulse: Activity,
  archive: Archive,
  scale: Scale,
  grievance: MessageSquareWarning,
  search: Search,
  pin: Pin,
  unpin: PinOff,
  signOut: LogOut,
  menu: Menu,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
} satisfies Record<string, LucideIcon>
type IconName = keyof typeof ICONS

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const C = ICONS[name]
  return <C size={size} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
}
