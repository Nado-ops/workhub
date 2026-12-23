import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Trophy } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTeam } from '../lib/team'
import { slaClock } from '../lib/format'
import AutoScroll from './AutoScroll'
import type { Ticket } from '../lib/types'

/**
 * Team pulse (admins, on Overview): who is carrying what today.
 * - Open tickets per person (and how many are late or due within 4 hours)
 * - Tickets solved and tasks finished, today and in the last 7 days — the champions.
 *   A solved ticket counts for the person who CLOSED it (tickets.resolved_by,
 *   migration 030), falling back to the assignee for old tickets.
 * - Open tasks and the projects they're on, with each project's progress
 * People with nothing open show up too, so you can see who's free to help.
 * Projects come from tasks: a task can be linked to a project, so a person's
 * projects are the ones they have open tasks on.
 */

export interface PersonLoad {
  id: string
  name: string
  open: number
  late: number
  solvedToday: number     // tickets closed today
  solvedWeek: number      // tickets closed in the last 7 days
  doneToday: number       // tasks finished today
  doneWeek: number        // tasks finished in the last 7 days
  tasks: number
  projects: { id: string; name: string; progress: number }[]
  onLeave: boolean // approved leave covers today
}

/** The winner of one day: most tickets closed, then most tasks finished. */
export interface DayChampion {
  day: Date
  name: string | null // null = nobody closed or finished anything that day
  tickets: number
  tasks: number
}

type OpenTicket = Pick<Ticket, 'id' | 'assignee_id' | 'due_at' | 'status'>
interface OpenTask {
  assignee_id: string | null
  project: { id: string; name: string; progress: number; status: string } | null
}

/** Loads everything the team view needs and works out one row per person. */
export function useTeamPulse(enabled: boolean) {
  const team = useTeam()
  const [open, setOpen] = useState<OpenTicket[]>([])
  const [solved, setSolved] = useState<{ by: string | null; at: string }[]>([])
  const [done, setDone] = useState<{ by: string | null; at: string }[]>([])
  const [loose, setLoose] = useState(0) // open tasks with nobody on them
  const [tasks, setTasks] = useState<OpenTask[]>([])
  const [away, setAway] = useState<string[]>([]) // ids of people on approved leave today

  useEffect(() => {
    if (!enabled) return
    const today = new Date(); today.setHours(0, 0, 0, 0)
    // Rolling 7 days, so Monday morning doesn't look like nobody did anything.
    const weekAgo = new Date(today); weekAgo.setDate(today.getDate() - 6)
    supabase.from('tickets').select('id, assignee_id, due_at, status').not('status', 'in', '(resolved,closed)')
      .then(({ data }) => setOpen((data as OpenTicket[] | null) ?? []))
    supabase.from('tickets').select('assignee_id, resolved_by, resolved_at').gte('resolved_at', weekAgo.toISOString())
      .then(({ data }) => setSolved(((data as { assignee_id: string | null; resolved_by: string | null; resolved_at: string }[] | null) ?? [])
        .map((t) => ({ by: t.resolved_by ?? t.assignee_id, at: t.resolved_at }))))
    supabase.from('tasks').select('assignee_id, done_at').eq('status', 'done').gte('done_at', weekAgo.toISOString())
      .then(({ data }) => setDone(((data as { assignee_id: string | null; done_at: string }[] | null) ?? []).map((t) => ({ by: t.assignee_id, at: t.done_at }))))
    supabase.from('tasks').select('assignee_id, project:projects(id, name, progress, status)').neq('status', 'done')
      .then(({ data }) => {
        const all = (data as OpenTask[] | null) ?? []
        setTasks(all)
        setLoose(all.filter((t) => !t.assignee_id).length)
      })
    // Local date as YYYY-MM-DD, so leave that starts or ends today counts.
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    supabase.from('leave_requests').select('user_id').eq('status', 'approved').lte('start_date', day).gte('end_date', day)
      .then(({ data }) => setAway(((data as { user_id: string }[] | null) ?? []).map((l) => l.user_id)))
  }, [enabled])

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const rows: PersonLoad[] = team.map((m) => {
    const mine = open.filter((t) => t.assignee_id === m.id)
    const myTasks = tasks.filter((t) => t.assignee_id === m.id)
    const projects = new Map<string, { id: string; name: string; progress: number }>()
    for (const t of myTasks) {
      if (t.project && t.project.status !== 'done') projects.set(t.project.id, { id: t.project.id, name: t.project.name, progress: t.project.progress })
    }
    const mySolved = solved.filter((t) => t.by === m.id)
    const myDone = done.filter((t) => t.by === m.id)
    return {
      id: m.id,
      name: m.full_name || m.email || 'Someone',
      open: mine.length,
      late: mine.filter((t) => ['breach', 'soon'].includes(slaClock(t.due_at, t.status).risk)).length,
      solvedToday: mySolved.filter((t) => new Date(t.at) >= today).length,
      solvedWeek: mySolved.length,
      doneToday: myDone.filter((t) => new Date(t.at) >= today).length,
      doneWeek: myDone.length,
      tasks: myTasks.length,
      projects: [...projects.values()].sort((a, b) => a.progress - b.progress), // least finished first
      onLeave: away.includes(m.id),
    }
  }).sort((a, b) => b.open + b.tasks - (a.open + a.tasks))

  // One champion per day for the last 7 days (today first).
  const names = new Map(rows.map((r) => [r.id, r.name]))
  const daily: DayChampion[] = []
  for (let i = 0; i < 7; i++) {
    const start = new Date(today); start.setDate(today.getDate() - i)
    const end = new Date(start); end.setDate(start.getDate() + 1)
    const within = (x: { at: string }) => { const d = new Date(x.at); return d >= start && d < end }
    const score = new Map<string, { tickets: number; tasks: number }>()
    for (const t of solved.filter(within)) if (t.by && names.has(t.by)) {
      const s = score.get(t.by) ?? { tickets: 0, tasks: 0 }; s.tickets++; score.set(t.by, s)
    }
    for (const t of done.filter(within)) if (t.by && names.has(t.by)) {
      const s = score.get(t.by) ?? { tickets: 0, tasks: 0 }; s.tasks++; score.set(t.by, s)
    }
    const best = [...score.entries()].sort((a, b) => b[1].tickets - a[1].tickets || b[1].tasks - a[1].tasks)[0]
    daily.push(best
      ? { day: start, name: names.get(best[0]) ?? null, tickets: best[1].tickets, tasks: best[1].tasks }
      : { day: start, name: null, tickets: 0, tasks: 0 })
  }

  const unassigned = open.filter((t) => !t.assignee_id).length
  return { rows, unassigned, looseTasks: loose, daily }
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

const loadOf = (r: PersonLoad) => r.open + r.tasks

/** Average of one number per person, counting only people who are at work today. */
function averageOf(rows: PersonLoad[], pick: (r: PersonLoad) => number) {
  const here = rows.filter((r) => !r.onLeave)
  return here.length ? here.reduce((n, r) => n + pick(r), 0) / here.length : 0
}
const averageLoad = (rows: PersonLoad[]) => averageOf(rows, loadOf)

/** Clearly above the rest: at least 4 AND well above the team average. A small gap (3 vs 1) isn't a story. */
const clearlyAbove = (value: number, avg: number) => avg > 0 && value >= Math.max(4, avg * 1.6)

/**
 * Tickets and tasks are judged SEPARATELY, so a pile of internal tasks doesn't
 * make someone look like they're doing all the ticket work (or the other way round).
 */
function heavyOn(r: PersonLoad, rows: PersonLoad[]) {
  if (r.onLeave) return null
  const tickets = clearlyAbove(r.open, averageOf(rows, (x) => x.open))
  const tasks = clearlyAbove(r.tasks, averageOf(rows, (x) => x.tasks))
  if (tickets && tasks) return 'tickets and tasks'
  if (tickets) return 'tickets'
  if (tasks) return 'tasks'
  return null
}
const isHeavy = (r: PersonLoad, rows: PersonLoad[]) => heavyOn(r, rows) !== null

/** How busy someone is compared with the rest of the team. */
function loadTag(r: PersonLoad, avg: number, rows: PersonLoad[]) {
  if (r.onLeave) return { text: 'On leave', cls: 'bg-info-soft text-info' }
  const load = loadOf(r)
  if (load === 0) return { text: 'Free to help', cls: 'bg-success-soft text-success' }
  if (isHeavy(r, rows)) return { text: 'Carrying a lot', cls: 'bg-danger-soft text-danger' }
  if (avg > 0 && load <= avg * 0.4) return { text: 'Has room', cls: 'bg-success-soft text-success' }
  return null
}

/** The small card: today's champions, who needs a hand and who's free. */
export function ChampionsCard({ rows, unassigned, looseTasks = 0, daily = [] }: { rows: PersonLoad[]; unassigned: number; looseTasks?: number; daily?: DayChampion[] }) {
  // Today if anyone finished something today, otherwise the last 7 days — never an empty "nobody did anything" on a quiet day.
  const anyToday = rows.some((r) => r.solvedToday + r.doneToday > 0)
  const score = (r: PersonLoad) => anyToday ? { tickets: r.solvedToday, tasks: r.doneToday } : { tickets: r.solvedWeek, tasks: r.doneWeek }
  const champs = rows
    .filter((r) => score(r).tickets + score(r).tasks > 0)
    .sort((a, b) => score(b).tickets - score(a).tickets || score(b).tasks - score(a).tasks)
    .slice(0, 3)
  const avg = averageLoad(rows)
  // Everyone who is clearly overloaded (could be nobody, could be two people).
  const heavy = rows.filter((r) => isHeavy(r, rows))
  const free = rows.filter((r) => !r.onLeave && (loadOf(r) === 0 || (avg > 0 && loadOf(r) <= avg * 0.4)))
  const away = rows.filter((r) => r.onLeave)

  return (
    <section className="card flex min-w-0 flex-[1_1_300px] flex-col p-6">
      <h2 className="font-semibold">{anyToday ? 'Today’s champions' : 'This week’s champions'}</h2>
      <p className="text-xs text-muted">Tickets closed and tasks finished {anyToday ? 'today' : 'in the last 7 days'} · from Work Hub only</p>
      <ol className="mt-4 flex flex-col gap-2.5">
        {champs.length === 0 && <li className="rounded-2xl bg-white/[0.03] px-4 py-5 text-center text-sm text-muted">Nothing closed or finished in the last 7 days.</li>}
        {champs.map((r, i) => (
          <li key={r.id} className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${i === 0 ? 'border-gold/30 bg-gold/[0.07]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
            <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${i === 0 ? 'bg-gold text-badge-ink' : 'bg-white/[0.08] text-soft'}`}>
              {i === 0 ? <Trophy size={15} strokeWidth={2} aria-label="Top today" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
            <span className="text-right text-sm font-semibold tabular-nums">
              {score(r).tickets}<span className="ml-1 text-xs font-normal text-muted">{score(r).tickets === 1 ? 'ticket' : 'tickets'}</span>
              {score(r).tasks > 0 && <span className="block text-xs font-normal text-muted">+ {score(r).tasks} {score(r).tasks === 1 ? 'task' : 'tasks'} done</span>}
            </span>
          </li>
        ))}
      </ol>

      {daily.length > 0 && (
        <div className="mt-5">
          <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Champion each day</p>
          <ul className="mt-2 flex flex-col">
            {daily.map((d, i) => (
              <li key={d.day.toISOString()} className="flex items-center gap-3 border-b border-white/[0.05] py-1.5 text-sm last:border-b-0">
                <span className="w-16 shrink-0 text-xs text-muted">
                  {i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.day.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric' })}
                </span>
                {d.name
                  ? <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                  : <span className="min-w-0 flex-1 text-xs text-muted">Nothing closed</span>}
                {d.name && (
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {d.tickets} {d.tickets === 1 ? 'ticket' : 'tickets'}{d.tasks > 0 ? ` · ${d.tasks} ${d.tasks === 1 ? 'task' : 'tasks'}` : ''}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-2 pt-5 text-sm">
        {heavy.map((h) => (
          <p key={h.id} className="flex items-start gap-2 text-soft">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span><b className="font-semibold text-text">{h.name}</b> has more open {heavyOn(h, rows)} than most: {h.open} open {h.open === 1 ? 'ticket' : 'tickets'}{h.late > 0 ? ` (${h.late} late)` : ''} and {h.tasks} {h.tasks === 1 ? 'task' : 'tasks'}.</span>
          </p>
        ))}
        {away.length > 0 && (
          <p className="flex items-start gap-2 text-soft">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-info" aria-hidden="true" />
            <span>On leave today: <b className="font-semibold text-text">{away.slice(0, 4).map((r) => r.name.split(' ')[0]).join(', ')}</b></span>
          </p>
        )}
        {free.length > 0 && (
          <p className="flex items-start gap-2 text-soft">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
            <span>Free to help: <b className="font-semibold text-text">{free.slice(0, 3).map((r) => r.name.split(' ')[0]).join(', ')}</b></span>
          </p>
        )}
        {unassigned > 0 && (
          <Link to="/app/tickets" className="flex items-start gap-2 text-soft no-underline hover:text-text">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
            <span>{unassigned} open {unassigned === 1 ? 'ticket has' : 'tickets have'} nobody on {unassigned === 1 ? 'it' : 'them'} yet.</span>
          </Link>
        )}
        {looseTasks > 0 && (
          <Link to="/app/tasks" className="flex items-start gap-2 text-soft no-underline hover:text-text">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
            <span>{looseTasks} open {looseTasks === 1 ? 'task has' : 'tasks have'} nobody on {looseTasks === 1 ? 'it' : 'them'} yet.</span>
          </Link>
        )}
      </div>
    </section>
  )
}

/** The wide card: one row per person with tickets, solved, tasks and project progress. */
export function TeamPulse({ rows }: { rows: PersonLoad[] }) {
  const max = Math.max(1, ...rows.map((r) => r.open))
  const avg = averageLoad(rows)
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">Team today</h2>
          <p className="text-xs text-muted">Open tickets and tasks assigned in Work Hub, how far projects are, and who’s free to help</p>
        </div>
        <Link to="/app/tasks" className="text-sm text-accent-text no-underline">Share out work in Tasks</Link>
      </div>

      {rows.length === 0 && <p className="mt-4 text-sm text-muted">No team members yet.</p>}
      {rows.length > 0 && (
        <div className="mt-5 hidden grid-cols-[minmax(180px,1.3fr)_minmax(150px,1fr)_110px_70px_minmax(200px,1.6fr)] gap-4 border-b border-white/[0.06] pb-2 text-[11px] font-medium tracking-wide text-muted uppercase lg:grid">
          <span>Person</span><span>Open tickets</span><span>Solved</span><span>Tasks</span><span>Projects</span>
        </div>
      )}
      {/* Long teams scroll by themselves like a ticker (pauses on hover; see AutoScroll). */}
      <AutoScroll label="Team list" maxHeight={440}>
      <ul className="flex flex-col">
        {rows.map((r) => {
          const tag = loadTag(r, avg, rows)
          return (
            <li key={r.id} className="grid gap-x-4 gap-y-2 border-b border-white/[0.05] py-3.5 last:border-b-0 lg:grid-cols-[minmax(180px,1.3fr)_minmax(150px,1fr)_110px_70px_minmax(200px,1.6fr)] lg:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] text-xs font-bold text-soft">{initials(r.name)}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{r.name}</p>
                  {tag && <span className={`mt-0.5 inline-block rounded-full px-2 py-px text-[10px] font-semibold ${tag.cls}`}>{tag.text}</span>}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-semibold tabular-nums">{r.open}</span>
                  <span className="text-xs text-muted lg:hidden">open tickets</span>
                  {r.late > 0 && <span className="text-xs font-medium text-danger">{r.late} late</span>}
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06]">
                  <div className={`h-full rounded-full ${r.late > 0 ? 'bg-danger/80' : 'bg-accent'}`} style={{ width: `${(r.open / max) * 100}%` }} />
                </div>
              </div>

              <p className="text-sm">
                <span className="font-semibold tabular-nums">{r.solvedToday}</span><span className="text-xs text-muted"> today</span>
                <span className="block text-xs text-muted">{r.solvedWeek} in 7 days</span>
              </p>

              <p className="text-sm"><span className="font-semibold tabular-nums">{r.tasks}</span><span className="text-xs text-muted lg:hidden"> open tasks</span></p>

              <div className="flex min-w-0 flex-col gap-1.5">
                {r.projects.length === 0 && <span className="text-xs text-muted">No project tasks</span>}
                {r.projects.slice(0, 3).map((p) => (
                  <Link key={p.id} to={`/app/projects/${p.id}`} className="group flex min-w-0 items-center gap-2.5 no-underline text-text">
                    <span className="min-w-0 flex-1 truncate text-xs group-hover:text-accent-text">{p.name}</span>
                    <span className="h-1 w-16 shrink-0 rounded-full bg-white/[0.08]">
                      <span className="block h-full rounded-full bg-success/80" style={{ width: `${p.progress}%` }} />
                    </span>
                    <span className="w-8 shrink-0 text-right text-[11px] text-muted tabular-nums">{p.progress}%</span>
                  </Link>
                ))}
                {r.projects.length > 3 && <span className="text-[11px] text-muted">+ {r.projects.length - 3} more</span>}
              </div>
            </li>
          )
        })}
      </ul>
      </AutoScroll>
    </section>
  )
}
