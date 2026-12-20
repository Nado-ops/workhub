import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Trophy } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTeam } from '../lib/team'
import { slaClock } from '../lib/format'
import type { Ticket } from '../lib/types'

/**
 * Team pulse (admins, on Overview): who is carrying what today.
 * - Open tickets per person (and how many are late or due within 4 hours)
 * - Tickets solved today and this week — the day's champions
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
  solvedToday: number
  solvedWeek: number
  tasks: number
  projects: { id: string; name: string; progress: number }[]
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
  const [solved, setSolved] = useState<{ assignee_id: string | null; resolved_at: string }[]>([])
  const [tasks, setTasks] = useState<OpenTask[]>([])

  useEffect(() => {
    if (!enabled) return
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
    supabase.from('tickets').select('id, assignee_id, due_at, status').not('status', 'in', '(resolved,closed)')
      .then(({ data }) => setOpen((data as OpenTicket[] | null) ?? []))
    supabase.from('tickets').select('assignee_id, resolved_at').gte('resolved_at', monday.toISOString())
      .then(({ data }) => setSolved((data as { assignee_id: string | null; resolved_at: string }[] | null) ?? []))
    supabase.from('tasks').select('assignee_id, project:projects(id, name, progress, status)').neq('status', 'done')
      .then(({ data }) => setTasks((data as OpenTask[] | null) ?? []))
  }, [enabled])

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const rows: PersonLoad[] = team.map((m) => {
    const mine = open.filter((t) => t.assignee_id === m.id)
    const myTasks = tasks.filter((t) => t.assignee_id === m.id)
    const projects = new Map<string, { id: string; name: string; progress: number }>()
    for (const t of myTasks) {
      if (t.project && t.project.status !== 'done') projects.set(t.project.id, { id: t.project.id, name: t.project.name, progress: t.project.progress })
    }
    const mySolved = solved.filter((t) => t.assignee_id === m.id)
    return {
      id: m.id,
      name: m.full_name || m.email || 'Someone',
      open: mine.length,
      late: mine.filter((t) => ['breach', 'soon'].includes(slaClock(t.due_at, t.status).risk)).length,
      solvedToday: mySolved.filter((t) => new Date(t.resolved_at) >= today).length,
      solvedWeek: mySolved.length,
      tasks: myTasks.length,
      projects: [...projects.values()].sort((a, b) => a.progress - b.progress), // least finished first
    }
  }).sort((a, b) => b.open + b.tasks - (a.open + a.tasks))

  const unassigned = open.filter((t) => !t.assignee_id).length
  return { rows, unassigned }
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

/** How busy someone is compared with the rest of the team. */
function loadTag(r: PersonLoad, avg: number) {
  const load = r.open + r.tasks
  if (load === 0) return { text: 'Free to help', cls: 'bg-success-soft text-success' }
  if (avg > 0 && load >= Math.max(4, avg * 1.6)) return { text: 'Carrying a lot', cls: 'bg-danger-soft text-danger' }
  if (avg > 0 && load <= avg * 0.4) return { text: 'Has room', cls: 'bg-success-soft text-success' }
  return null
}

/** The small card: today's champions, who needs a hand and who's free. */
export function ChampionsCard({ rows, unassigned }: { rows: PersonLoad[]; unassigned: number }) {
  const champs = rows.filter((r) => r.solvedToday > 0).sort((a, b) => b.solvedToday - a.solvedToday || b.solvedWeek - a.solvedWeek).slice(0, 3)
  const avg = rows.length ? rows.reduce((n, r) => n + r.open + r.tasks, 0) / rows.length : 0
  const heavy = [...rows].sort((a, b) => b.open + b.tasks - (a.open + a.tasks))[0]
  const free = rows.filter((r) => r.open + r.tasks === 0 || (avg > 0 && r.open + r.tasks <= avg * 0.4))

  return (
    <section className="card flex min-w-0 flex-[1_1_300px] flex-col p-6">
      <h2 className="font-semibold">Today’s champions</h2>
      <p className="text-xs text-muted">Most tickets solved today</p>
      <ol className="mt-4 flex flex-col gap-2.5">
        {champs.length === 0 && <li className="rounded-2xl bg-white/[0.03] px-4 py-5 text-center text-sm text-muted">No tickets solved yet today.</li>}
        {champs.map((r, i) => (
          <li key={r.id} className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${i === 0 ? 'border-gold/30 bg-gold/[0.07]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
            <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${i === 0 ? 'bg-gold text-badge-ink' : 'bg-white/[0.08] text-soft'}`}>
              {i === 0 ? <Trophy size={15} strokeWidth={2} aria-label="Top today" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
            <span className="text-sm font-semibold tabular-nums">{r.solvedToday}<span className="ml-1 text-xs font-normal text-muted">solved</span></span>
          </li>
        ))}
      </ol>

      <div className="mt-auto flex flex-col gap-2 pt-5 text-sm">
        {heavy && heavy.open + heavy.tasks > 0 && (
          <p className="flex items-start gap-2 text-soft">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span><b className="font-semibold text-text">{heavy.name}</b> is carrying the most: {heavy.open} open {heavy.open === 1 ? 'ticket' : 'tickets'}{heavy.late > 0 ? ` (${heavy.late} late)` : ''} and {heavy.tasks} {heavy.tasks === 1 ? 'task' : 'tasks'}.</span>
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
      </div>
    </section>
  )
}

/** The wide card: one row per person with tickets, solved, tasks and project progress. */
export function TeamPulse({ rows }: { rows: PersonLoad[] }) {
  const max = Math.max(1, ...rows.map((r) => r.open))
  const avg = rows.length ? rows.reduce((n, r) => n + r.open + r.tasks, 0) / rows.length : 0
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">Team today</h2>
          <p className="text-xs text-muted">Who’s carrying what, how far their projects are, and who’s free to help</p>
        </div>
        <Link to="/app/tasks" className="text-sm text-accent-text no-underline">Share out work in Tasks</Link>
      </div>

      {rows.length === 0 && <p className="mt-4 text-sm text-muted">No team members yet.</p>}
      {rows.length > 0 && (
        <div className="mt-5 hidden grid-cols-[minmax(180px,1.3fr)_minmax(150px,1fr)_110px_70px_minmax(200px,1.6fr)] gap-4 border-b border-white/[0.06] pb-2 text-[11px] font-medium tracking-wide text-muted uppercase lg:grid">
          <span>Person</span><span>Open tickets</span><span>Solved</span><span>Tasks</span><span>Projects</span>
        </div>
      )}
      <ul className="flex flex-col">
        {rows.map((r) => {
          const tag = loadTag(r, avg)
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
                <span className="block text-xs text-muted">{r.solvedWeek} this week</span>
              </p>

              <p className="text-sm"><span className="font-semibold tabular-nums">{r.tasks}</span><span className="text-xs text-muted lg:hidden"> open tasks</span></p>

              <div className="flex min-w-0 flex-col gap-1.5">
                {r.projects.length === 0 && <span className="text-xs text-muted">No project tasks</span>}
                {r.projects.slice(0, 3).map((p) => (
                  <Link key={p.id} to="/app/projects" className="group flex min-w-0 items-center gap-2.5 no-underline text-text">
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
    </section>
  )
}
