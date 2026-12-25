import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { listClients } from '../../lib/clients'
import type { Client, Extra, Project, ProjectPhase, ProjectStatus } from '../../lib/types'
import { PHASES, PHASE_LABEL, rand, shortDate, todayISO } from '../../lib/format'
import Tabs from '../../components/Tabs'
import DeletedProjects from '../../components/DeletedProjects'
import PhaseSteps from '../../components/PhaseSteps'
import { Clock } from 'lucide-react'
import { useCampuses } from '../../lib/campuses'
import { capital } from '../../lib/siteWord'

export type ProjectRow = Project & { client: { name: string } | null; extras: Extra[] }

/** Projects for admin & staff: cards by status. Click one to open its own page (ProjectPage). */
export default function Projects() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<ProjectRow[]>([])
  const [items, setItems] = useState<{ project_id: string; status: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<ProjectStatus>('active')
  const [client, setClient] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [archived, setArchived] = useState<Set<string>>(new Set()) // archived clients: their projects stay off this page

  useEffect(() => {
    listClients().then((list) => setArchived(new Set(list.filter((c) => c.archived).map((c) => c.id))))
    supabase.from('projects').select('*, client:clients(name), extras(*)').order('due_date', { nullsFirst: false }).then(({ data, error }) => {
      if (error) setError(error.message)
      setRows((data as ProjectRow[] | null) ?? [])
      setLoading(false)
    })
    // Open checklist items, for "3 to do · 1 blocked" on the cards (stays empty until migration 035 is run)
    supabase.from('project_items').select('project_id, status').neq('status', 'done').then(({ data }) => setItems(data ?? []))
  }, [])

  const current = rows.filter((r) => !r.client_id || !archived.has(r.client_id))
  const clientNames = [...new Set(current.map((r) => r.client?.name ?? 'Internal'))].sort()
  const inClient = current.filter((r) => !client || (r.client?.name ?? 'Internal') === client)
  const count = (s: ProjectStatus) => inClient.filter((r) => r.status === s).length
  const shown = inClient.filter((r) => r.status === tab)
  const dueSoon = inClient.filter((r) => r.status === 'active' && r.due_date && r.due_date <= todayISO(7)).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Projects</h1>
          <p className="mt-1 text-sm text-muted">
            {count('active')} active, {dueSoon} due within a week, {inClient.filter((r) => r.waiting_on_client).length} waiting on a client
          </p>
        </div>
        <button className="btn-primary" onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : '+ New project'}</button>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      {adding && (
        <section className="card flex flex-col gap-4 p-5">
          <h2 className="text-lg font-semibold">New project</h2>
          <ProjectForm project={null} onSaved={(id) => navigate(`/app/projects/${id}`)} />
        </section>
      )}

      <div className="card overflow-hidden">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'active', label: 'Active', count: count('active') },
            { key: 'on_hold', label: 'On hold', count: count('on_hold') },
            { key: 'done', label: 'Done', count: count('done') },
          ]}
        />
        {clientNames.length > 1 && (
          <div className="px-4 pt-4">
            <select className="input max-w-xs" aria-label="Show projects for" value={client} onChange={(e) => setClient(e.target.value)}>
              <option value="">All clients</option>
              {clientNames.map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
        )}
        {loading && <p className="p-5 text-sm text-muted">Loading projects…</p>}
        {!loading && shown.length === 0 && <p className="p-5 text-sm text-muted">No projects here yet. Use New project to start one.</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5 p-4">
          {shown.map((p) => <ProjectCard key={p.id} p={p} open={items.filter((i) => i.project_id === p.id)} />)}
        </div>
      </div>
      <DeletedProjects />
    </div>
  )
}

/** One project as a card. `open` = its checklist items that aren't done. */
export function ProjectCard({ p, open }: { p: ProjectRow; open: { status: string }[] }) {
  const blocked = open.filter((i) => i.status === 'waiting').length
  const approvedExtras = p.extras.filter((e) => e.status === 'approved').reduce((s, e) => s + Number(e.amount), 0)
  const waitingExtras = p.extras.filter((e) => e.status === 'waiting').length
  const soon = p.status === 'active' && p.due_date && p.due_date <= todayISO(7)
  return (
    <Link to={`/app/projects/${p.id}`} className="card flex flex-col gap-3.5 p-4 text-left text-text no-underline hover:border-line-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted">{p.client?.name ?? 'Internal'}</p>
          <p className="mt-0.5 font-semibold">{p.name}</p>
        </div>
        {p.type && <span className="pill shrink-0 bg-violet-soft text-violet">{p.type}</span>}
      </div>
      <div>
        <div className="flex justify-between text-xs text-soft"><span>{PHASE_LABEL[p.phase]} phase</span><span>{p.progress}%</span></div>
        <div className="mt-1.5 h-1.5 rounded bg-raised">
          <div className={`h-1.5 rounded ${p.status === 'on_hold' ? 'bg-line-2' : 'bg-accent'}`} style={{ width: `${p.progress}%` }} />
        </div>
      </div>
      <PhaseSteps phase={p.phase} done={p.status === 'done'} />
      <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
        <span className={`inline-flex items-center gap-1.5 ${soon ? 'text-warn' : 'text-soft'}`}><Clock size={13} strokeWidth={1.75} aria-hidden="true" />{p.due_date ? `Due ${shortDate(p.due_date)}` : 'No due date'}</span>
        <span className="text-muted">
          {p.budget ? rand(Number(p.budget) + approvedExtras) : ''}
          {approvedExtras > 0 && ' incl. extras'}
        </span>
      </div>
      {p.waiting_on_client && <p className="rounded-lg bg-info-soft px-2.5 py-2 text-xs text-info">Waiting on client approval</p>}
      {waitingExtras > 0 && <p className="rounded-lg bg-warn-soft px-2.5 py-2 text-xs text-warn">{waitingExtras} extra waiting for the client's answer</p>}
      {open.length > 0 && (
        <p className="text-xs text-soft">
          {open.length} still to do{blocked > 0 && <span className="text-warn">, {blocked} waiting on someone</span>}
        </p>
      )}
    </Link>
  )
}

/** Add a project, or change its details. `clientId` fills in the client when adding from a client's page. */
export function ProjectForm({ project, clientId, campusId, onSaved }: { project: Project | null; clientId?: string; campusId?: string; onSaved: (id: string) => void }) {
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[]>([])
  useEffect(() => {
    listClients().then(setClients)
  }, [])
  const [f, setF] = useState({
    client_id: project?.client_id ?? clientId ?? '',
    campus_id: project?.campus_id ?? campusId ?? '',
    name: project?.name ?? '',
    type: project?.type ?? '',
    phase: project?.phase ?? ('plan' as ProjectPhase),
    progress: String(project?.progress ?? 0),
    status: project?.status ?? ('active' as ProjectStatus),
    budget: String(project?.budget ?? ''),
    quoted_hours: String(project?.quoted_hours ?? ''),
    due_date: project?.due_date ?? '',
    summary: project?.summary ?? '',
    waiting_on_client: project?.waiting_on_client ?? false,
  })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string | boolean) => setF((cur) => ({ ...cur, [k]: v }))
  const { campuses, word } = useCampuses(f.client_id || null)

  // Ticking checklist items changes the progress in the database; show the new % here
  // so "Save changes" doesn't put the old number back.
  useEffect(() => {
    if (project) setF((cur) => ({ ...cur, progress: String(project.progress) }))
  }, [project?.progress])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const row = {
      client_id: f.client_id || null,
      name: f.name.trim(),
      type: f.type.trim() || null,
      phase: f.phase,
      progress: Math.min(100, Math.max(0, Math.round(Number(f.progress) || 0))),
      status: f.status,
      budget: Number(f.budget) || 0,
      quoted_hours: Number(f.quoted_hours) || 0,
      due_date: f.due_date || null,
      waiting_on_client: f.waiting_on_client,
      // Summary only when it changes, so saving still works before migration 035 is run
      ...(f.summary.trim() !== (project?.summary ?? '') ? { summary: f.summary.trim() || null } : {}),
      // Campus only when this client has campuses (so saving still works before migration 032 is run)
      ...(campuses.length > 0 || f.campus_id ? { campus_id: f.campus_id || null } : {}),
    }
    const { data, error } = project
      ? await supabase.from('projects').update(row).eq('id', project.id).select('id').single()
      : await supabase.from('projects').insert(row).select('id').single()
    setBusy(false)
    if (error) { setMsg(error.message); return }
    setMsg('Saved.')
    onSaved(data.id)
  }

  return (
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="label flex-[1_1_200px]">Client
          <select className="input" value={f.client_id} onChange={(e) => setF((cur) => ({ ...cur, client_id: e.target.value, campus_id: '' }))}>
            <option value="">Internal (no client)</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {campuses.length > 0 && (
          <label className="label flex-[1_1_180px]">{capital(word.one)}
            <select className="input" value={f.campus_id} onChange={(e) => set('campus_id', e.target.value)}>
              <option value="">Whole client</option>
              {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label className="label flex-[2_1_240px]">Project name
          <input className="input" required value={f.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="label flex-[1_1_160px]">Type
          <input className="input" list="project-types" value={f.type} onChange={(e) => set('type', e.target.value)} placeholder="Divi website" />
          <datalist id="project-types"><option value="Divi website" /><option value="Nova SIS" /><option value="Retainer" /><option value="Own product" /><option value="Course design" /></datalist>
        </label>
        <label className="label flex-[1_1_130px]">Phase
          <select className="input" value={f.phase} onChange={(e) => set('phase', e.target.value)}>
            {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
          </select>
        </label>
        <label className="label flex-[1_1_110px]">Progress %
          <input className="input" type="number" min={0} max={100} value={f.progress} onChange={(e) => set('progress', e.target.value)}
            title="Worked out from the checklist once the project has one" />
        </label>
        <label className="label flex-[1_1_130px]">Status
          <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="active">Active</option><option value="on_hold">On hold</option><option value="done">Done</option>
          </select>
        </label>
        <label className="label flex-[1_1_130px]">Budget (R)
          <input className="input" inputMode="decimal" value={f.budget} onChange={(e) => set('budget', e.target.value)} />
        </label>
        <label className="label flex-[1_1_120px]">Quoted hours
          <input className="input" inputMode="decimal" value={f.quoted_hours} onChange={(e) => set('quoted_hours', e.target.value)} />
        </label>
        <label className="label flex-[1_1_150px]">Due date
          <input className="input" type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} />
        </label>
        <label className="label basis-full">What this project is for (the client can read this)
          <textarea className="input min-h-16 py-2" maxLength={600} value={f.summary} onChange={(e) => set('summary', e.target.value)} placeholder="One portal for sign-ups, payments and certificates." />
        </label>
        <label className="flex basis-full items-center gap-2.5 text-sm text-soft">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={f.waiting_on_client} onChange={(e) => set('waiting_on_client', e.target.checked)} />
          Waiting on the client (e.g. for a design approval)
        </label>
        <button className="btn-primary" disabled={busy}>{project ? 'Save changes' : 'Create project'}</button>
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </form>
  )
}

/** Extra work outside the quote. The client approves or declines it in their portal. */
export function ExtrasEditor({ project, onChange }: { project: Project & { extras: Extra[] }; onChange: () => void }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('extras').insert({
      project_id: project.id, client_id: project.client_id, name: name.trim(), note: note.trim() || null, amount: Number(amount) || 0,
    })
    if (error) { setError(error.message); return }
    setName(''); setNote(''); setAmount('')
    onChange()
  }

  const tone = { waiting: 'bg-warn-soft text-warn', approved: 'bg-success-soft text-success', declined: 'bg-raised text-muted' }
  const label = { waiting: 'Waiting for client', approved: 'Approved', declined: 'Declined' }

  return (
    <div>
      <h3 className="font-semibold">Extra work</h3>
      <p className="mt-0.5 text-xs text-muted">Anything outside the original quote. It shows on the client's dashboard for them to approve.</p>
      {project.extras.map((x) => (
        <div key={x.id} className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <div className="min-w-0 flex-[1_1_220px]">
            <p className="text-sm font-medium">{x.name}</p>
            {x.note && <p className="text-xs text-muted">{x.note}</p>}
          </div>
          <b className="text-sm">{rand(Number(x.amount))}</b>
          <span className={`pill ${tone[x.status]}`}>{label[x.status]}</span>
        </div>
      ))}
      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="label flex-[2_1_220px]">Extra
          <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Online booking calendar" />
        </label>
        <label className="label flex-[2_1_220px]">Short note for the client
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Adds 2 days to the project" />
        </label>
        <label className="label flex-[1_1_110px]">Price (R)
          <input className="input" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <button className="btn-ghost">Send to client</button>
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  )
}
