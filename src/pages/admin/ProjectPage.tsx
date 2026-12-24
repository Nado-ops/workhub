import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ExternalLink } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { listFiles } from '../../lib/files'
import { rand, shortDate, STATUS_LABEL, STATUS_STYLE, ticketRef, todayISO } from '../../lib/format'
import { blockedBy, friendlyError, loadProject, type FullProject, type ProjectResource, type ProjectUpdate } from '../../lib/projects'
import { personName, useTeam } from '../../lib/team'
import type { Ticket } from '../../lib/types'
import Tabs from '../../components/Tabs'
import PhaseSteps from '../../components/PhaseSteps'
import ProgressTrack from '../../components/ProgressTrack'
import ProjectChecklist, { type ProjectItem } from '../../components/ProjectChecklist'
import ProjectFiles from '../../components/ProjectFiles'
import ProjectResources from '../../components/ProjectResources'
import ProjectUpdates, { UpdateList } from '../../components/ProjectUpdates'
import LogWork from '../../components/LogWork'
import ImportWork from '../../components/ImportWork'
import WorkDone from '../../components/WorkDone'
import ProjectWorkflow from '../../components/ProjectWorkflow'
import { ExtrasEditor, ProjectForm } from './Projects'
import { TASK_SELECT, TaskCard, TaskForm, type Task } from './Tasks'

const TABS = ['overview', 'checklist', 'done', 'steps', 'resources', 'updates', 'tasks', 'details'] as const
type Tab = (typeof TABS)[number]

interface Data { project: FullProject | null; items: ProjectItem[]; resources: ProjectResource[]; updates: ProjectUpdate[]; error: { message: string; code?: string } | null }

/** One project on its own page: what's open, what's blocked and by whom, the steps, links, decisions and tasks. */
export default function ProjectPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<Data | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [logging, setLogging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [saves, setSaves] = useState(0) // goes up after each "Add work", so an open checklist reloads

  const load = useCallback(async () => {
    const [d, t, k] = await Promise.all([
      loadProject(id),
      supabase.from('tasks').select(TASK_SELECT).eq('project_id', id).order('due_on', { nullsFirst: false }),
      supabase.from('tickets').select('*').eq('project_id', id).not('status', 'in', '(resolved,closed)').order('created_at', { ascending: false }),
    ])
    setData(d)
    setTasks((t.data as Task[] | null) ?? [])
    setTickets((k.data as Ticket[] | null) ?? [])
  }, [id])
  useEffect(() => { load() }, [load])

  // The open tab lives in the address, so Back works and a tab can be linked to
  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'overview'
  // replace: clicking through tabs doesn't pile up in the history, so Back leaves the page in one go
  const go = (t: Tab) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true })

  if (!data) return <p className="pt-4 text-sm text-muted">Loading project…</p>
  const { project, items, resources, updates } = data
  if (!project) {
    return (
      <div className="card mt-2 p-6">
        <p className="font-semibold">We couldn’t find that project.</p>
        <p className="mt-1 text-sm text-muted">It may have been deleted, or it isn’t shared with you.</p>
        <Link to="/app/projects" className="btn-ghost mt-4 no-underline">See all projects</Link>
      </div>
    )
  }

  async function remove() {
    if (!project) return
    if (window.prompt(`This deletes the project with its checklist, files, links and updates. Type its name to confirm: ${project.name}`)?.trim() !== project.name.trim()) return
    // Files first: once the project is gone, nobody may open or delete them any more
    const files = await listFiles('project-files', project.id)
    if (files.length) {
      const { error } = await supabase.storage.from('project-files').remove(files.map((f) => f.path))
      if (error) return window.alert(error.message)
    }
    const { error } = await supabase.from('projects').delete().eq('id', project.id)
    if (error) window.alert(error.message)
    else navigate('/app/projects')
  }

  const openTasks = tasks.filter((t) => t.status !== 'done')

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <Link to={project.client ? `/app/clients/${project.client.id}` : '/app/projects'} className="inline-flex min-h-8 items-center gap-1 text-sm text-soft no-underline hover:text-accent-text">
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />{project.client?.name ?? 'All projects'}
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-3xl">
            <h1 className="text-balance text-2xl font-semibold">{project.name}</h1>
            {project.summary && <p className="mt-2 text-soft">{project.summary}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/app/project-report/${project.id}`} className="btn-ghost no-underline">Export report</Link>
            <button className="btn-ghost" onClick={() => go('details')}>Edit details</button>
            <button className="btn-ghost" onClick={() => { setImporting(true); setLogging(false) }}>Import</button>
            {!logging && <button className="btn-primary" onClick={() => { setLogging(true); setImporting(false) }}>Add work</button>}
          </div>
        </div>
      </header>

      {importing && (
        <ImportWork project={project} onClose={() => setImporting(false)}
          onSaved={async () => {
            await load()
            setSaves((n) => n + 1)
            setImporting(false)
            go('done')
          }} />
      )}

      {logging && (
        <LogWork projectId={project.id} items={items} hasClient={!!project.client_id} onClose={() => setLogging(false)}
          onSaved={async (status) => {
            await load()
            setSaves((n) => n + 1)
            setLogging(false)
            go(status === 'done' ? 'done' : 'checklist') // show it where it landed
          }} />
      )}

      {data.error && <p className="card p-4 text-sm text-warn">{friendlyError(data.error)}</p>}

      <section aria-label="Progress" className="card grid gap-5 p-5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(260px,0.6fr)] lg:items-center">
        <p className="font-display text-5xl leading-none">{project.progress}%</p>
        {items.length > 0
          ? <ProgressTrack items={items} />
          : <p className="text-sm text-muted">Add checklist items and the progress is worked out for you.</p>}
        <PhaseSteps phase={project.phase} done={project.status === 'done'} />
      </section>

      <div className="card overflow-clip">
        <Tabs sticky value={tab} onChange={go} tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'checklist', label: 'Checklist', count: items.filter((i) => i.status !== 'done').length },
          { key: 'done', label: 'Work done', count: items.filter((i) => i.status === 'done').length },
          { key: 'steps', label: 'How it’s done' },
          { key: 'resources', label: 'Files and links' },
          { key: 'updates', label: 'Updates', count: updates.length },
          { key: 'tasks', label: 'Tasks and tickets', count: openTasks.length + tickets.length },
          { key: 'details', label: 'Details' },
        ]} />
        <div className="p-4 sm:p-5">
          {tab === 'overview' && <Overview project={project} items={items} resources={resources} updates={updates} go={go} />}
          {tab === 'checklist' && <ProjectChecklist key={saves} projectId={project.id} onChange={load} />}
          {tab === 'done' && <WorkDone items={items} />}
          {tab === 'steps' && <ProjectWorkflow projectId={project.id} editable />}
          {tab === 'resources' && (
            <div className="flex flex-col gap-8">
              <ProjectFiles projectId={project.id} />
              <section aria-labelledby="all-links-title">
                <h2 id="all-links-title" className="mb-3 text-lg font-semibold">Links</h2>
                <ProjectResources projectId={project.id} rows={resources} onChange={load} />
              </section>
            </div>
          )}
          {tab === 'updates' && <ProjectUpdates projectId={project.id} rows={updates} onChange={load} />}
          {tab === 'tasks' && <TasksAndTickets project={project} tasks={tasks} tickets={tickets} onChange={load} />}
          {tab === 'details' && (
            <div className="flex flex-col gap-6">
              <ProjectForm key={project.id} project={project} onSaved={load} />
              {project.client_id && <div className="border-t border-line pt-5"><ExtrasEditor project={project} onChange={load} /></div>}
              <div className="border-t border-line pt-4">
                <button className="cursor-pointer text-sm text-muted hover:text-danger" onClick={remove}>Delete this project…</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** The answer to "where are we?": what's stuck and who can unstick it, what to do next, and what was decided. */
function Overview({ project, items, resources, updates, go }: {
  project: FullProject; items: ProjectItem[]; resources: ProjectResource[]; updates: ProjectUpdate[]; go: (t: Tab) => void
}) {
  const team = useTeam()
  const blocked = blockedBy(items)
  // Things already started come first, then the next ones on the list
  const next = [...items.filter((i) => i.status === 'doing'), ...items.filter((i) => i.status === 'todo')].slice(0, 6)
  const extras = project.extras.filter((e) => e.status === 'approved').reduce((sum, e) => sum + Number(e.amount), 0)
  const late = project.status === 'active' && !!project.due_date && project.due_date < todayISO()

  return (
    <div className="grid gap-x-8 gap-y-7 lg:grid-cols-[minmax(0,1.6fr)_minmax(240px,1fr)]">
      <div className="flex min-w-0 flex-col gap-7">
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="text-lg font-semibold">Waiting on</h2>
          {project.waiting_on_client && <p className="mt-2 rounded-xl bg-info-soft px-3 py-2.5 text-sm text-info">The client has to approve something before we can carry on.</p>}
          {blocked.length === 0 && !project.waiting_on_client && <p className="mt-2 text-sm text-muted">Nothing is blocked right now.</p>}
          <ul className="mt-3 flex flex-col gap-3">
            {blocked.map(([who, list]) => (
              <li key={who} className="rounded-xl bg-warn-soft px-4 py-3">
                <p className="font-semibold text-warn">{who}</p>
                <ul className="mt-1.5 flex flex-col gap-2">
                  {list.map((i) => (
                    <li key={i.id} className="text-sm">{i.title}{i.notes && <span className="block text-xs text-soft">{i.notes}</span>}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="next-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="next-title" className="text-lg font-semibold">Next up</h2>
            <button className="min-h-8 cursor-pointer text-sm text-accent-text hover:underline" onClick={() => go('checklist')}>Open the checklist</button>
          </div>
          {next.length === 0 && <p className="mt-2 text-sm text-muted">{items.length ? 'Everything else is done.' : 'The checklist is empty.'}</p>}
          <ul className="mt-2 divide-y divide-line">
            {next.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{i.title}</p>
                  {(i.owner_id || i.due_date) && (
                    <p className="text-xs text-muted">
                      {i.owner_id && personName(team.find((t) => t.id === i.owner_id))}{i.owner_id && i.due_date && ', '}{i.due_date && `due ${shortDate(i.due_date)}`}
                    </p>
                  )}
                </div>
                {i.status === 'doing' && <span className="pill shrink-0 bg-info-soft text-info">In progress</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-7">
        <section aria-labelledby="facts-title">
          <h2 id="facts-title" className="text-lg font-semibold">Key facts</h2>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm [&_dd]:text-right [&_dt]:text-muted">
            <dt>Client</dt><dd>{project.client ? <Link to={`/app/clients/${project.client.id}`} className="text-accent-text no-underline hover:underline">{project.client.name}</Link> : 'Internal'}</dd>
            {project.type && <><dt>Type</dt><dd>{project.type}</dd></>}
            <dt>Status</dt><dd>{{ active: 'Active', on_hold: 'On hold', done: 'Done' }[project.status]}</dd>
            <dt>Due</dt><dd className={late ? 'font-semibold text-danger' : ''}>{project.due_date ? shortDate(project.due_date) : 'Not set'}{late && ' (late)'}</dd>
            {Number(project.budget) > 0 && <><dt>Budget</dt><dd>{rand(Number(project.budget) + extras)}{extras > 0 && ' with extras'}</dd></>}
            {Number(project.quoted_hours) > 0 && <><dt>Quoted hours</dt><dd>{project.quoted_hours}</dd></>}
          </dl>
        </section>

        <section aria-labelledby="links-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="links-title" className="text-lg font-semibold">Files and links</h2>
            <button className="min-h-8 cursor-pointer text-sm text-accent-text hover:underline" onClick={() => go('resources')}>{'Open'}</button>
          </div>
          {resources.length === 0 && <p className="mt-2 text-sm text-muted">No links yet.</p>}
          <ul className="mt-1">
            {resources.slice(0, 7).map((r) => (
              <li key={r.id}>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex min-h-10 items-center justify-between gap-2 text-sm text-soft no-underline hover:text-accent-text">
                  <span className="truncate">{r.label}</span><ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted" />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="latest-title">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="latest-title" className="text-lg font-semibold">Latest updates</h2>
            <button className="min-h-8 cursor-pointer text-sm text-accent-text hover:underline" onClick={() => go('updates')}>{updates.length ? 'See all' : 'Add one'}</button>
          </div>
          {updates.length === 0 ? <p className="text-sm text-muted">Nothing logged yet.</p> : <UpdateList rows={updates.slice(0, 3)} />}
        </section>
      </div>
    </div>
  )
}

function TasksAndTickets({ project, tasks, tickets, onChange }: { project: FullProject; tasks: Task[]; tickets: Ticket[]; onChange: () => void }) {
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  return (
    <div className="flex flex-col gap-6">
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Team tasks</h2>
          <button className="btn-ghost" onClick={() => setEditing(editing ? null : 'new')}>{editing ? 'Close' : 'Add a task'}</button>
        </div>
        {editing && (
          <div className="mb-4">
            <TaskForm key={editing === 'new' ? 'new' : editing.id} task={editing === 'new' ? null : editing} clientId={project.client_id} projectId={project.id}
              onDone={() => { setEditing(null); onChange() }} />
          </div>
        )}
        {tasks.length === 0 && <p className="text-sm text-muted">No tasks yet. Give someone on the team a piece of this project.</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {tasks.map((t) => <TaskCard key={t.id} task={t} showAssignee onOpen={() => setEditing(t)} onChange={onChange} />)}
        </div>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Open tickets</h2>
        {tickets.length === 0 && <p className="text-sm text-muted">No open tickets are linked to this project.</p>}
        <TicketList tickets={tickets} />
      </section>
    </div>
  )
}

/** A short list of tickets, also used on the client page. */
export function TicketList({ tickets }: { tickets: Pick<Ticket, 'id' | 'title' | 'status'>[] }) {
  return (
    <ul className="divide-y divide-line">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link to={`/app/tickets/${t.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm text-text no-underline hover:text-accent-text">
            <span className="min-w-0 truncate"><span className="text-muted">{ticketRef(t.id)}</span> {t.title}</span>
            <span className={`pill shrink-0 ${STATUS_STYLE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
