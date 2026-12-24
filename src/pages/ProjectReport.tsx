import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Clock, Square, SquareCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { displayName, listFiles } from '../lib/files'
import { formatDuration, shortDate, todayISO } from '../lib/format'
import { friendlyError, loadProject } from '../lib/projects'
import { useBusiness } from '../lib/business'
import { STATUS_LABEL, type ProjectItem } from '../components/ProjectChecklist'
import PhaseSteps from '../components/PhaseSteps'
import PrintBar from '../components/PrintBar'
import ProgressTrack from '../components/ProgressTrack'
import WorkDone from '../components/WorkDone'

// The parts of the report. Untick one above the page to leave it out of the PDF.
const PARTS = [
  { key: 'diagram', label: 'Diagram' },
  { key: 'done', label: 'Work done' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'steps', label: 'How it’s done' },
  { key: 'updates', label: 'Decisions and notes' },
  { key: 'links', label: 'Links and files' },
] as const
type Part = (typeof PARTS)[number]['key']
const TEAM_ONLY: Part[] = ['updates', 'links'] // clients can't see these in their portal either

interface Step { id: string; title: string; details: string | null; owner: string | null }
interface Training { id: string; topic: string; trained_on: string; minutes: number | null; attendees: string | null }
interface Data {
  project: Awaited<ReturnType<typeof loadProject>>
  steps: Step[]
  training: Training[]
  files: string[]
  error: string | null
}

async function loadReport(id: string): Promise<Data> {
  const [project, steps, training, files] = await Promise.all([
    loadProject(id),
    supabase.from('workflow_steps').select('id, title, details, owner').eq('project_id', id).order('position'),
    supabase.from('training_sessions').select('id, topic, trained_on, minutes, attendees').eq('project_id', id).order('trained_on'),
    listFiles('project-files', id),
  ])
  const error = project.error ?? steps.error ?? training.error
  return {
    project,
    steps: (steps.data as Step[] | null) ?? [],
    training: (training.data as Training[] | null) ?? [],
    files: files.map((f) => displayName(f.path)),
    error: error ? friendlyError(error) : null,
  }
}

/** Group the checklist by area, in the order the areas first appear. */
function byArea(items: ProjectItem[]) {
  const map = new Map<string, ProjectItem[]>()
  for (const i of items) {
    const area = i.area?.trim() || 'Other work'
    map.set(area, [...(map.get(area) ?? []), i])
  }
  return [...map.entries()]
}

/**
 * One project as a full report to print or save as a PDF (/app/project-report/:id).
 * "For the client" (?for=client) leaves out everything the client can't see in their portal.
 */
export default function ProjectReport() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const business = useBusiness()
  const [data, setData] = useState<Data | null>(null)
  const [hidden, setHidden] = useState<Part[]>([])
  const forClient = params.get('for') === 'client'

  useEffect(() => {
    let current = true // ignore the answer if the page has moved on to another project
    setData(null)
    loadReport(id).then((d) => { if (current) setData(d) })
    return () => { current = false }
  }, [id])

  const project = data?.project.project
  // The page title becomes the PDF's file name
  useEffect(() => {
    if (project) document.title = `${project.name} report ${todayISO()}`
    return () => { document.title = 'Work Hub' }
  }, [project])

  const parts = PARTS.filter((p) => !forClient || !TEAM_ONLY.includes(p.key))
  const show = (key: Part) => parts.some((p) => p.key === key) && !hidden.includes(key)
  const toggle = (key: Part) => setHidden((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]))

  const items = (data?.project.items ?? []).filter((i) => !forClient || i.client_visible)
  const areas = byArea(items)
  const open = items.filter((i) => i.status !== 'done')
  const updates = data?.project.updates ?? []
  const resources = data?.project.resources ?? []

  return (
    <div className="min-h-screen bg-ink print:bg-white">
      <PrintBar back={`/app/projects/${id}`}>
        <select className="input h-10 w-auto" aria-label="Who is it for" value={forClient ? 'client' : 'team'}
          onChange={(e) => setParams(e.target.value === 'client' ? { for: 'client' } : {})}>
          <option value="team">Full report (team)</option>
          <option value="client">For the client</option>
        </select>
      </PrintBar>

      <fieldset className="mx-auto flex w-full max-w-[210mm] flex-wrap gap-x-5 gap-y-1 px-4 pt-4 print:hidden">
        <legend className="sr-only">What to include</legend>
        {parts.map((p) => (
          <label key={p.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-soft">
            <input type="checkbox" className="size-4 accent-accent" checked={!hidden.includes(p.key)} onChange={() => toggle(p.key)} />
            {p.label}
          </label>
        ))}
        {forClient && <p className="basis-full text-xs text-muted">Leaves out open work, decisions, links and files, the same as their portal.</p>}
      </fieldset>

      {!data && <p className="p-10 text-center text-muted">Loading…</p>}
      {data?.error && <p className="p-10 text-center text-danger">{data.error}</p>}
      {data && !data.error && !project && <p className="p-10 text-center text-muted">We couldn’t find that project.</p>}

      {data && project && !data.error && (
        <main className="print-page report-page mx-auto my-6 w-full max-w-[210mm] bg-white px-5 py-8 text-[13px] text-text shadow-sm sm:px-[14mm] sm:py-[14mm] print:my-0 print:max-w-none print:p-0 print:shadow-none">
          <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
            <div>
              <img src="/logo-wordmark.png" alt="Work Hub" className="h-9 w-auto" />
              <p className="mt-2 text-soft">{business.name}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-soft">Project report, {shortDate(todayISO())}</p>
              <h1 className="mt-1 text-xl font-bold">{project.name}</h1>
              {project.client && <p className="text-base font-semibold">{project.client.name}</p>}
            </div>
          </header>

          <section className="mt-6" aria-label="Summary">
            {project.summary && <p className="mb-5 max-w-[65ch] text-sm">{project.summary}</p>}
            <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              {/* A client copy holds only shared work, so its bar would read 100%. Show the real figure alone. */}
              <p><span className="font-display text-4xl leading-none">{project.progress}%</span> <span className="text-soft">complete</span></p>
              {!forClient && items.length > 0 && <ProgressTrack items={items} />}
            </div>
            <div className="mt-4"><PhaseSteps phase={project.phase} done={project.status === 'done'} /></div>
            {project.due_date && <p className="mt-3 text-soft">Due {shortDate(project.due_date)}</p>}
          </section>

          {show('diagram') && areas.length > 0 && (
            <Section title="The project in one picture">
              <FlowDiagram areas={areas} showOpen={!forClient} />
            </Section>
          )}

          {show('done') && (
            <Section title="Work done">
              <WorkDone items={items} undated="No exact date" />
            </Section>
          )}

          {show('checklist') && items.length > 0 && (
            <Section title="Checklist">
              {!forClient && <p className="mb-3 text-soft">{items.length - open.length} of {items.length} done.</p>}
              <div className="flex flex-col gap-5">
                {areas.map(([area, list]) => (
                  <div key={area} className="break-inside-avoid">
                    <h3 className="border-b border-line pb-1.5 font-semibold">{area}</h3>
                    <ul>
                      {list.map((i) => <ChecklistRow key={i.id} item={i} />)}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {show('steps') && (data.steps.length > 0 || data.training.length > 0) && (
            <Section title="How it’s done">
              <ol className="flex flex-col gap-4">
                {data.steps.map((s, n) => (
                  <li key={s.id} className="flex break-inside-avoid gap-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-ink">{n + 1}</span>
                    <div className="min-w-0">
                      <h3 className="font-semibold">{s.title}{s.owner && <span className="ml-2 font-normal text-muted">{s.owner}</span>}</h3>
                      {s.details && <p className="mt-1 whitespace-pre-wrap text-soft">{s.details}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              {data.training.length > 0 && (
                <div className="mt-5">
                  <h3 className="font-semibold">Training given</h3>
                  <ul className="mt-1">
                    {data.training.map((t) => (
                      <li key={t.id} className="border-b border-line py-2 last:border-b-0">
                        {t.topic}
                        <span className="block text-soft">{shortDate(t.trained_on)}{t.minutes ? `, ${formatDuration(t.minutes)}` : ''}{t.attendees ? `. Trained: ${t.attendees}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          )}

          {show('updates') && updates.length > 0 && (
            <Section title="Decisions and notes">
              <ul>
                {updates.map((u) => (
                  <li key={u.id} className="grid break-inside-avoid gap-x-6 border-b border-line py-2 last:border-b-0 sm:grid-cols-[110px_minmax(0,1fr)]">
                    <span className="text-soft">{shortDate(u.happened_on)}</span>
                    <span className="whitespace-pre-wrap">{u.kind === 'decision' && <b>Decision: </b>}{u.body}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {show('links') && (resources.length > 0 || data.files.length > 0) && (
            <Section title="Links and files">
              <ul>
                {resources.map((r) => (
                  <li key={r.id} className="break-inside-avoid border-b border-line py-2 last:border-b-0">
                    <span className="font-medium">{r.label}</span>{r.note && <span className="text-soft">, {r.note}</span>}
                    <a href={r.url} className="block break-all text-accent-text">{r.url}</a>
                  </li>
                ))}
                {data.files.map((name, n) => <li key={`${name}-${n}`} className="border-b border-line py-2 last:border-b-0">{name} <span className="text-muted">(file in Work Hub)</span></li>)}
              </ul>
            </Section>
          )}
        </main>
      )}
    </div>
  )
}

/** The areas of work as boxes joined by arrows, in checklist order. Each box shows how much of it is finished. */
function FlowDiagram({ areas, showOpen }: { areas: [string, ProjectItem[]][]; showOpen: boolean }) {
  return (
    <ol className="flex flex-wrap items-stretch gap-y-3">
      {areas.map(([area, list], n) => {
        const done = list.filter((i) => i.status === 'done').length
        const waiting = list.filter((i) => i.status === 'waiting')
        // A client copy doesn't list open work, so it can't say that an area is finished
        const finished = showOpen && done === list.length
        const who = [...new Set(waiting.map((i) => i.waiting_on?.trim()).filter(Boolean))].join(', ')
        return (
          // Three boxes to a row on paper: each one takes a third, with room for its arrow
            <li key={area} className="flex w-full break-inside-avoid items-center sm:w-1/3">
              <div className={`flex h-full min-w-0 flex-1 flex-col rounded-lg border p-3 ${finished ? 'border-success bg-success-soft' : waiting.length ? 'border-warn bg-warn-soft' : 'border-line-2 bg-raised'}`}>
                <p className="font-semibold">{n + 1}. {area}</p>
                <p className={`mt-1 flex items-center gap-1.5 ${finished ? 'text-success' : 'text-soft'}`}>
                  {finished && <Check size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />}
                  {showOpen ? `${done} of ${list.length} done` : `${done} done`}
                </p>
                {waiting.length > 0 && (
                  <p className="mt-1 flex items-center gap-1.5 text-warn">
                    <Clock size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />{who ? `Waiting on ${who}` : 'Waiting'}
                  </p>
                )}
              </div>
              <span className="flex w-7 shrink-0 justify-center text-muted" aria-hidden="true">
                {n < areas.length - 1 && <ArrowRight size={16} strokeWidth={1.75} />}
              </span>
            </li>
        )
      })}
    </ol>
  )
}

function ChecklistRow({ item }: { item: ProjectItem }) {
  const done = item.status === 'done'
  const Box = done ? SquareCheck : Square
  return (
    <li className="flex items-start gap-2.5 border-b border-line py-2 last:border-b-0">
      <Box size={16} strokeWidth={1.75} aria-hidden="true" className={`mt-0.5 shrink-0 ${done ? 'text-success' : 'text-muted'}`} />
      <span className="min-w-0 flex-1">{item.title}</span>
      <span className="shrink-0 text-right text-soft">
        {done
          ? (item.done_on ? shortDate(item.done_on) : 'Done')
          : item.status === 'waiting' && item.waiting_on ? `Waiting on ${item.waiting_on}` : STATUS_LABEL[item.status]}
      </span>
    </li>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-8"><h2 className="mb-3 break-after-avoid text-base font-semibold">{title}</h2>{children}</section>
}
