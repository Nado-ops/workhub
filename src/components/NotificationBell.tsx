import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Bell, CalendarDays, Globe, Megaphone, MessageCircle, Palmtree, Receipt, ReceiptText, SquareCheckBig, Ticket, type LucideIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { timeAgo } from '../lib/format'

interface Note { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

// One thin line icon per kind of notification (no emojis).
const ICON: Record<string, LucideIcon> = { website: Globe, event: CalendarDays, task: SquareCheckBig, ticket: Ticket, message: MessageCircle, announcement: Megaphone, leave: Palmtree, claim: Receipt, requisition: ReceiptText }

/** The bell in the menu. Notifications are made by the database (migration 008); this shows yours. */
export default function NotificationBell() {
  const [notes, setNotes] = useState<Note[]>([])
  const [open, setOpen] = useState(false)
  const { profile } = useAuth()
  // Whether you also get these by email (profiles.email_notifications, migration 009).
  const [byEmail, setByEmail] = useState<boolean | null>(null)
  useEffect(() => {
    if (!profile) return
    supabase.from('profiles').select('email_notifications').eq('id', profile.id).maybeSingle()
      .then(({ data }) => setByEmail((data as { email_notifications?: boolean } | null)?.email_notifications ?? null))
  }, [profile])
  async function setEmail(on: boolean) {
    if (!profile) return
    setByEmail(on)
    await supabase.from('profiles').update({ email_notifications: on }).eq('id', profile.id)
  }
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const location = useLocation()

  async function load() {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)
    setNotes((data as Note[] | null) ?? [])
  }
  // Check when you change page, and every minute.
  useEffect(() => { load() }, [location.pathname])
  useEffect(() => {
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [])
  // Close the list when you click somewhere else.
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const unread = notes.filter((n) => !n.read_at).length

  async function openNote(n: Note) {
    if (!n.read_at) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id)
    setOpen(false)
    if (n.link) navigate(n.link)
    load()
  }
  async function clearAll() {
    if (!window.confirm('Remove all your notifications?')) return
    await supabase.from('notifications').delete().not('id', 'is', null) // the database only lets you delete your own
    load()
  }
  async function readAll() {
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
    load()
  }

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-line bg-panel/70 text-soft hover:bg-hover hover:text-text"
      >
        <Bell size={17} strokeWidth={1.75} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute top-11 right-0 z-50 w-[min(340px,calc(100vw-40px))] overflow-hidden rounded-2xl border border-line bg-panel shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            <span className="flex gap-3">
              {unread > 0 && <button className="text-xs text-accent-text hover:underline" onClick={readAll}>Mark all read</button>}
              {notes.length > 0 && <button className="text-xs text-muted hover:text-danger" onClick={clearAll}>Clear all</button>}
            </span>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {notes.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">You're all caught up.</li>}
            {notes.map((n) => (
              <li key={n.id}>
                <button onClick={() => openNote(n)} className={`flex w-full cursor-pointer gap-3 border-b border-line px-4 py-3 text-left hover:bg-hover ${n.read_at ? '' : 'bg-accent-soft/60'}`}>
                  <NoteIcon kind={n.kind} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${n.read_at ? '' : 'font-semibold'}`}>{n.title}</span>
                    {n.body && <span className="block truncate text-xs text-muted">{n.body}</span>}
                    <span className="block text-[11px] text-muted">{timeAgo(n.created_at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="New" />}
                </button>
              </li>
            ))}
          </ul>
          {byEmail !== null && (
            <label className="flex items-center gap-2 border-t border-line px-4 py-3 text-xs text-soft">
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={byEmail} onChange={(e) => setEmail(e.target.checked)} />
              Also email me about tasks, events, announcements, leave and claims
            </label>
          )}
        </div>
      )}
    </div>
  )
}

/** The small round icon at the start of a notification. */
function NoteIcon({ kind }: { kind: string }) {
  const C = ICON[kind] ?? Bell
  return (
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-soft">
      <C size={15} strokeWidth={1.75} />
    </span>
  )
}
