import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ExternalLink } from 'lucide-react'
import CoursePreview from '../../components/CoursePreview'
import PlaybookSketch from '../../components/PlaybookSketch'
import Tabs from '../../components/Tabs'
import { useCampuses } from '../../lib/campuses'
import { listClients, type ClientChoice } from '../../lib/clients'
import {
  buildChecklist, COURSE_DESIGNS, lookCode, MOODLE_VERSIONS, previewPath, safeColour, startCourseProject,
  type CourseDesign as Design, type MoodleVersion,
} from '../../lib/courseDesigns'
import { capital } from '../../lib/siteWord'
import { PLAYBOOK, PLAYBOOK_GROUPS, PLUGINS } from '../../lib/moodlePlaybook'

const TABS = ['designs', 'playbook', 'versions'] as const
type Tab = (typeof TABS)[number]

/** Course design (Resources): pick a look for a Moodle course, start its project, and find out how to build each part. */
export default function CourseDesign() {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'designs'

  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <h1>Course design</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Choose the design here first, then build it in Moodle. Every design uses only what comes with Moodle.</p>
      </div>
      <div className="card overflow-clip">
        <Tabs sticky value={tab} onChange={(t) => setParams(t === 'designs' ? {} : { tab: t }, { replace: true })} tabs={[
          { key: 'designs', label: 'Designs' },
          { key: 'playbook', label: 'Moodle playbook' },
          { key: 'versions', label: 'Versions and plugins' },
        ]} />
        <div className="p-4 sm:p-5">
          {tab === 'designs' && <Designs />}
          {tab === 'playbook' && <Playbook />}
          {tab === 'versions' && <Versions />}
        </div>
      </div>
    </div>
  )
}

/* ---------- Designs ---------- */

function Designs() {
  const [version, setVersion] = useState<MoodleVersion>('5.2')
  const [colour, setColour] = useState('') // empty = each design's own colour
  const [picked, setPicked] = useState<Design | null>(null)
  const shown = COURSE_DESIGNS.filter((d) => d.checkedOn.includes(version))
  const colourOf = (d: Design) => safeColour(colour, d.colour)

  if (picked) return <Chosen key={picked.key} design={picked} colour={colourOf(picked)} setColour={setColour} version={version} onBack={() => setPicked(null)} />

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="label w-44">The client’s Moodle version
          <select className="input" value={version} onChange={(e) => setVersion(e.target.value as MoodleVersion)}>
            {MOODLE_VERSIONS.map((v) => <option key={v} value={v}>Moodle {v}</option>)}
          </select>
        </label>
        <ColourField value={colour || COURSE_DESIGNS[0].colour} onChange={setColour} />
        {colour && <button type="button" className="btn-ghost h-11" onClick={() => setColour('')}>Use sample colours</button>}
      </div>

      {shown.length === 0 && (
        <div className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          No design has been checked on Moodle {version} yet, so none is offered. Check one on that version first, then add the version to it.
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-5">
        {shown.map((d) => (
          <article key={d.key} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-raised">
            <div role="img" aria-label={`Preview of the ${d.name} design`}><CoursePreview design={d} colour={colourOf(d)} small /></div>
            <div className="flex flex-1 flex-col gap-3 p-5">
              <div>
                <h2 className="text-xl font-semibold">{d.name}</h2>
                <p className="mt-0.5 text-sm text-accent-text">{d.bestFor}</p>
              </div>
              <p className="text-sm text-soft">{d.mood}</p>
              <p className="text-xs text-muted">{d.format}. No plugins needed.</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <button type="button" className="btn-primary" onClick={() => setPicked(d)}>Use this design</button>
                <Link to={previewPath(d, colourOf(d))} className="btn-ghost no-underline">Full preview</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

function ColourField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="label w-36">Client’s colour
      <input type="color" className="input cursor-pointer p-1.5" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** One design: start the project on the left, how to build it on the right. */
function Chosen({ design, colour, setColour, version, onBack }: { design: Design; colour: string; setColour: (v: string) => void; version: MoodleVersion; onBack: () => void }) {
  const navigate = useNavigate()
  const [clients, setClients] = useState<ClientChoice[]>([])
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [campusId, setCampusId] = useState('')
  const [modules, setModules] = useState('6')
  const [category, setCategory] = useState('')
  const [copied, setCopied] = useState<'' | 'yes' | 'no'>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<string | null>(null) // the project exists, but part of it didn't save
  const { campuses, word } = useCampuses(clientId || null)
  useEffect(() => { listClients().then(setClients) }, [])

  const count = Math.min(20, Math.max(1, Math.round(Number(modules) || 1)))
  const code = category ? lookCode(design, colour, category) : ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || made) return // never make the same project twice
    setBusy(true)
    setError(null)
    const result = await startCourseProject({ design, name, clientId, campusId, modules: count, colour, version })
    setBusy(false)
    if (result.id && !result.error) { navigate(`/app/projects/${result.id}?tab=checklist`); return }
    setMade(result.id)
    setError(result.id ? `The project was created, but part of it didn’t save: ${result.error}` : result.error)
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied('yes') } catch { setCopied('no') }
    window.setTimeout(() => setCopied(''), 2500)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{design.name}</h2>
          <p className="mt-0.5 text-sm text-muted">{design.bestFor}</p>
        </div>
        <button type="button" className="btn-ghost" onClick={onBack}>All designs</button>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <div role="img" aria-label={`Preview of the ${design.name} design`} className="overflow-hidden rounded-xl border border-line-2"><CoursePreview design={design} colour={colour} course={name} small /></div>
            <Link to={previewPath(design, colour, name)} className="mt-2 inline-flex min-h-8 items-center text-sm text-accent-text no-underline hover:underline">Show the client the full preview</Link>
          </div>

          <form onSubmit={submit} className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold">Start the project</h3>
            <label className="label">Course name
              <input className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="label">Client
              <select className="input" value={clientId} onChange={(e) => { setClientId(e.target.value); setCampusId('') }}>
                <option value="">Internal (no client)</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            {campuses.length > 0 && (
              <label className="label">{capital(word.one)}
                <select className="input" value={campusId} onChange={(e) => setCampusId(e.target.value)}>
                  <option value="">All</option>
                  {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-3">
              <label className="label w-36">Number of {design.unit.toLowerCase()}s
                <input className="input" type="number" min={1} max={20} required value={modules} onChange={(e) => setModules(e.target.value)} />
              </label>
              <ColourField value={colour} onChange={setColour} />
            </div>
            <p className="text-sm text-muted">Creates a project with a checklist of {buildChecklist(design, count).length} items, ready to give to the team.</p>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {made
              ? <Link to={`/app/projects/${made}`} className="btn-primary self-start no-underline">Open the project</Link>
              : <button className="btn-primary self-start" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create the project'}</button>}
          </form>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <h3 className="text-lg font-semibold">Every {design.unit.toLowerCase()} holds</h3>
            <ul className="mt-2 divide-y divide-line">
              {design.pattern.map((p) => (
                <li key={p.name} className="flex justify-between gap-3 py-2.5 text-sm"><span>{p.name}</span><span className="shrink-0 text-muted">{p.activity}</span></li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-lg font-semibold">Set it up in Moodle {version}</h3>
            <ol className="mt-2 flex list-decimal flex-col gap-3 pl-5 text-sm marker:text-accent-text">
              {design.setup.map((s) => <li key={s.title}>{s.title}{s.notes && <span className="mt-0.5 block text-muted">{s.notes}</span>}</li>)}
            </ol>
          </section>

          <section>
            <h3 className="text-lg font-semibold">Look code</h3>
            <p className="mt-1 text-sm text-muted">
              Open the client’s course category in Moodle. The number after “categoryid=” in the address goes here, so the look stays on their courses only.
            </p>
            <label className="label mt-3 w-44">Moodle category number
              <input className="input" inputMode="numeric" value={category} onChange={(e) => setCategory(e.target.value.replace(/\D/g, '').slice(0, 9))} />
            </label>
            {code && (
              <>
                <pre tabIndex={0} aria-label="Look code" className="mt-3 max-h-72 overflow-auto rounded-xl border border-line bg-well p-3 text-xs leading-relaxed text-soft">{code}</pre>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" className="btn-ghost" onClick={copy}>{copied === 'yes' ? <><Check size={14} strokeWidth={2} aria-hidden="true" />Copied</> : 'Copy the code'}</button>
                  <span role="status" className="text-xs text-muted">{copied === 'no' && 'Copy didn’t work here. Select the code above instead.'}</span>
                </div>
                <p className="mt-2 text-xs text-muted">Add it below any code already there. Try it on a test site first: a mistake in this box can affect the whole site’s look.</p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

/* ---------- Playbook ---------- */

function Playbook() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()
  const found = PLAYBOOK.filter((p) => !q || `${p.name} ${p.uses} ${p.what} ${p.useWhen}`.toLowerCase().includes(q))
  // The open page is in the address, so you can send a colleague straight to it
  const current = PLAYBOOK.find((p) => p.key === params.get('page')) ?? PLAYBOOK[0]

  return (
    <div className="grid items-start gap-6 md:grid-cols-[230px_minmax(0,1fr)]">
      <nav aria-label="Playbook pages" className="flex flex-col gap-3">
        <input className="input" type="search" placeholder="Search, e.g. wiki" aria-label="Search the playbook" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex max-h-60 flex-col gap-3 overflow-y-auto md:max-h-none">
          {found.length === 0 && <p className="text-sm text-muted">Nothing matches that search.</p>}
          {PLAYBOOK_GROUPS.map((g) => {
            const pages = found.filter((p) => p.group === g)
            return pages.length > 0 && (
              <div key={g}>
                <p className="px-3 text-xs text-muted">{g}</p>
                {pages.map((p) => (
                  <button key={p.key} type="button" aria-current={p.key === current.key ? 'page' : undefined}
                    onClick={() => setParams({ tab: 'playbook', page: p.key }, { replace: true })}
                    className={`block min-h-10 w-full cursor-pointer rounded-lg px-3 text-left text-sm ${p.key === current.key ? 'bg-hover font-semibold text-accent-text' : 'text-soft hover:bg-white/[0.04]'}`}>
                    {p.name}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      </nav>

      <article className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">{current.name}</h2>
          <p className="mt-1 text-sm text-muted">In Moodle: {current.uses}. Comes with 5.2, no plugin needed.</p>
          <p className="mt-4 max-w-prose">{current.what}</p>
          <p className="mt-2 max-w-prose text-soft"><b className="font-semibold">Use it when:</b> {current.useWhen}</p>
          <h3 className="mt-6 font-semibold">How to set it up</h3>
          <ol className="mt-2 flex max-w-prose list-decimal flex-col gap-2 pl-5 text-sm marker:text-accent-text">
            {current.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <p className="mt-5 max-w-prose rounded-xl bg-info-soft px-4 py-3 text-sm text-info">{current.tip}</p>
        </div>
        <PlaybookSketch kind={current.sketch} />
      </article>
    </div>
  )
}

/* ---------- Versions and plugins ---------- */

function Versions() {
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <section>
        <h2 className="text-lg font-semibold">Which version are we on?</h2>
        <p className="mt-2 text-sm text-soft">In Moodle, open Site administration &gt; General &gt; Notifications. The version is at the bottom. Only a site administrator can see it.</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm [&_dt]:font-semibold">
          <dt>Moodle 5.2</dt><dd className="text-soft">Released 20 April 2026. Fixes until 19 April 2027, security fixes until 4 October 2027.</dd>
          <dt>Moodle 5.3</dt><dd className="text-soft">The newest version, released 5 October 2026. Long-term support, with security fixes until 1 October 2029. Our designs haven’t been checked on it yet.</dd>
        </dl>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Before anyone installs a plugin</h2>
        <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-sm text-soft marker:text-accent-text">
          <li>Look in the playbook first. Moodle may already do it.</li>
          <li>Open the plugin’s page on moodle.org and check that its newest version lists your Moodle version.</li>
          <li>Check when it was last updated, and read the latest comments.</li>
          <li>Install it on a test site and build one module with it.</li>
          <li>Ask the site administrator to install it on the live site, after a backup.</li>
        </ol>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Plugins we looked at for 5.2</h2>
        <p className="mt-1 text-sm text-muted">Checked 25 December 2026. New releases come out often, so open the plugin’s page before you decide.</p>
        <ul className="mt-3 divide-y divide-line">
          {PLUGINS.map((p) => (
            <li key={p.name} className="py-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{p.name}</span>
                <span className={`pill ${p.ok ? 'bg-success-soft text-success' : 'bg-warn-soft text-warn'}`}>{p.ok ? 'Works on 5.2' : 'Not confirmed for 5.2'}</span>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-accent-text no-underline hover:underline">Plugin page<ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" /></a>
              </div>
              <p className="mt-1.5 text-sm text-soft">{p.what} {p.finding}</p>
              <p className="mt-1 text-sm text-muted">Use instead: {p.instead}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Who can do what</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm [&_dt]:font-semibold">
          <dt>Teacher</dt><dd className="text-soft">Builds sections and activities, sets completion, marks work.</dd>
          <dt>Manager</dt><dd className="text-soft">Also creates courses and categories, and enrols people.</dd>
          <dt>Site administrator</dt><dd className="text-soft">Also installs plugins, changes the theme and adds the look code.</dd>
        </dl>
      </section>
    </div>
  )
}
