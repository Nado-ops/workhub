import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ExternalLink, Lock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { canDo, useAuth } from '../../auth/AuthProvider'
import type { Client, Doc, DocTotals, Ticket } from '../../lib/types'
import type { Site } from '../../lib/cms'
import { docStatus, STATUS_TEXT, STATUS_TONE } from '../../lib/finance'
import { rand, shortDate } from '../../lib/format'
import { blockedBy, UPDATE_SELECT, type ProjectUpdate } from '../../lib/projects'
import Tabs from '../../components/Tabs'
import ClientCampuses from '../../components/ClientCampuses'
import ClientSupport from '../../components/ClientSupport'
import type { ProjectItem } from '../../components/ProjectChecklist'
import { UpdateList } from '../../components/ProjectUpdates'
import { ClientForm, ClientPeople, RemoveClient } from './Clients'
import { LoginRow, type Login } from './Logins'
import { ProjectCard, ProjectForm, type ProjectRow } from './Projects'
import { TicketList } from './ProjectPage'
import { TASK_SELECT, TaskCard, TaskForm, type Task } from './Tasks'

const TABS = ['overview', 'projects', 'support', 'people', 'access', 'business', 'details'] as const
type Tab = (typeof TABS)[number]

interface DealRow { id: string; company: string; stage: string; amount: number; next_step: string | null; next_step_on: string | null }
interface VendorRow { id: string; name: string; purpose: string | null; cost: number; currency: string; billing_cycle: string; renewal_date: string | null }

interface Hub {
  client: Client | null
  projects: ProjectRow[]
  items: ProjectItem[]
  updates: ProjectUpdate[]
  tickets: Ticket[]
  tasks: Task[]
  sites: Site[]
  logins: Login[]
  vaultOpen: boolean
  deals: DealRow[]
  docs: Doc[]
  totals: Map<string, number>
  vendors: VendorRow[]
}

const DEAL_STAGE: Record<string, string> = {
  lead: 'Lead', contacted: 'Contacted', proposal_sent: 'Proposal sent', negotiation: 'Negotiation', won: 'Won', lost: 'Lost',
}

/**
 * One client, everything in one place: projects, support, people, websites, logins, deals, money and reports.
 * The database decides what each person may see, so staff without Finance simply get no quotes or vendors.
 */
export default function ClientPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const finance = canDo(profile, 'finance')
  const [params, setParams] = useSearchParams()
  const [hub, setHub] = useState<Hub | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [client, projects, tickets, tasks, sites, logins, access, deals, docs, vendors] = await Promise.all([
      supabase.from('clients').select('*').eq('id', id).maybeSingle(),
      supabase.from('projects').select('*, client:clients(name), extras(*)').eq('client_id', id).order('created_at', { ascending: false }),
      supabase.from('tickets').select('*').eq('client_id', id).not('status', 'in', '(resolved,closed)').order('created_at', { ascending: false }),
      supabase.from('tasks').select(TASK_SELECT).eq('client_id', id).neq('status', 'done').order('due_on', { nullsFirst: false }),
      supabase.from('sites').select('*').eq('client_id', id).order('name'),
      supabase.from('credentials').select('id, client_id, label, kind, url, updated_at, client:clients(name)').eq('client_id', id).order('label'),
      supabase.rpc('my_vault_until'),
      supabase.from('deals').select('id, company, stage, amount, next_step, next_step_on').eq('client_id', id).order('created_at', { ascending: false }),
      finance ? supabase.from('documents').select('*').eq('client_id', id).order('created_at', { ascending: false }) : null,
      finance ? supabase.from('vendors').select('id, name, purpose, cost, currency, billing_cycle, renewal_date').eq('client_id', id).eq('status', 'active').order('name') : null,
    ])
    const failed = [client, projects, tickets, tasks, sites, logins, deals, docs, vendors].find((r) => r?.error)
    setError(failed?.error?.message ?? null)

    const projectRows = (projects.data as ProjectRow[] | null) ?? []
    const docRows = (docs?.data as Doc[] | null) ?? []
    const projectIds = projectRows.map((p) => p.id)
    // Second round: things that hang off the projects and documents (empty until migration 035 is run)
    const [items, updates, totals] = await Promise.all([
      projectIds.length ? supabase.from('project_items').select('*').in('project_id', projectIds).neq('status', 'done').order('position') : null,
      projectIds.length ? supabase.from('project_updates').select(UPDATE_SELECT).in('project_id', projectIds).order('happened_on', { ascending: false }).order('created_at', { ascending: false }).limit(5) : null,
      docRows.length ? supabase.from('document_totals').select('*').in('document_id', docRows.map((d) => d.id)) : null,
    ])

    setHub({
      client: client.data as Client | null,
      projects: projectRows,
      items: (items?.data as ProjectItem[] | null) ?? [],
      updates: (updates?.data as ProjectUpdate[] | null) ?? [],
      tickets: (tickets.data as Ticket[] | null) ?? [],
      tasks: (tasks.data as Task[] | null) ?? [],
      sites: (sites.data as Site[] | null) ?? [],
      logins: (logins.data as unknown as Login[] | null) ?? [],
      vaultOpen: !!access.data,
      deals: (deals.data as DealRow[] | null) ?? [],
      docs: docRows,
      totals: new Map(((totals?.data as DocTotals[] | null) ?? []).map((t) => [t.document_id, Number(t.total)])),
      vendors: (vendors?.data as VendorRow[] | null) ?? [],
    })
  }, [id, finance])
  useEffect(() => { load() }, [load])

  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'overview'
  // replace: clicking through tabs doesn't pile up in the history, so Back leaves the page in one go
  const go = (t: Tab) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true })

  if (!hub) return <p className="pt-4 text-sm text-muted">Loading client…</p>
  const { client } = hub
  if (!client) {
    return (
      <div className="card mt-2 p-6">
        <p className="font-semibold">We couldn’t find that client.</p>
        <p className="mt-1 text-sm text-muted">{error ?? 'They may have been deleted, or they aren’t shared with you.'}</p>
        <Link to="/app/clients" className="btn-ghost mt-4 no-underline">See all clients</Link>
      </div>
    )
  }

  const active = hub.projects.filter((p) => p.status === 'active')

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <Link to="/app/clients" className="inline-flex min-h-8 items-center gap-1 text-sm text-soft no-underline hover:text-accent-text">
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />All clients
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-balance text-2xl font-semibold">{client.name}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
              {client.plan && <span>{client.plan}</span>}
              {Number(client.monthly_fee) > 0 && <span>{rand(Number(client.monthly_fee))} a month</span>}
              {client.archived_at && <span className="text-warn">Archived {shortDate(client.archived_at)}</span>}
              {client.is_private && <span className="inline-flex items-center gap-1 text-muted"><Lock size={13} strokeWidth={1.75} aria-hidden="true" />Private: only you can see this client</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/app/report?client=${client.id}`} className="btn-ghost no-underline">Monthly report</Link>
            <Link to={`/app/work-report?client=${client.id}`} className="btn-ghost no-underline">Work done</Link>
          </div>
        </div>
      </header>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="card overflow-clip">
        <Tabs sticky value={tab} onChange={go} tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'projects', label: 'Projects', count: hub.projects.length },
          { key: 'support', label: 'Support and tasks', count: hub.tickets.length + hub.tasks.length },
          { key: 'people', label: 'People' },
          { key: 'access', label: 'Websites and logins', count: hub.sites.length + hub.logins.length },
          { key: 'business', label: finance ? 'Deals and money' : 'Deals', count: hub.deals.length + hub.docs.length + hub.vendors.length },
          { key: 'details', label: 'Details' },
        ]} />
        <div className="p-4 sm:p-5">
          {tab === 'overview' && <Overview hub={hub} active={active} go={go} />}
          {tab === 'projects' && <ProjectsTab hub={hub} clientId={client.id} />}
          {tab === 'support' && <SupportTab hub={hub} clientId={client.id} onChange={load} />}
          {tab === 'people' && (
            <div className="grid gap-8 lg:grid-cols-2">
              <ClientPeople clientId={client.id} />
              <ClientCampuses clientId={client.id} />
            </div>
          )}
          {tab === 'access' && <AccessTab hub={hub} clientId={client.id} isAdmin={isAdmin} onChange={load} />}
          {tab === 'business' && <BusinessTab hub={hub} finance={finance} isAdmin={isAdmin} />}
          {tab === 'details' && (
            <div className="flex flex-col gap-5">
              <ClientForm key={client.id} client={client} onSaved={load} />
              <RemoveClient client={client} onDone={() => navigate('/app/clients')} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** A titled block with an optional link on the right. */
function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
const textLink = 'min-h-8 cursor-pointer text-sm text-accent-text no-underline hover:underline'

function Overview({ hub, active, go }: { hub: Hub; active: ProjectRow[]; go: (t: Tab) => void }) {
  const blocked = blockedBy(hub.items)
  const projectName = (id: string) => hub.projects.find((p) => p.id === id)?.name
  return (
    <div className="flex flex-col gap-8">
      <Block title="Active projects" action={<button className={textLink} onClick={() => go('projects')}>{hub.projects.length ? 'All projects' : 'Start a project'}</button>}>
        {active.length === 0 && <p className="text-sm text-muted">No active projects.</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5">
          {active.map((p) => <ProjectCard key={p.id} p={p} open={hub.items.filter((i) => i.project_id === p.id)} />)}
        </div>
      </Block>

      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
        <Block title="Waiting on">
          {blocked.length === 0 && <p className="text-sm text-muted">Nothing is blocked right now.</p>}
          <ul className="flex flex-col gap-3">
            {blocked.map(([who, list]) => (
              <li key={who} className="rounded-xl bg-warn-soft px-4 py-3">
                <p className="font-semibold text-warn">{who}</p>
                {list.map((i) => (
                  <Link key={i.id} to={`/app/projects/${i.project_id}`} className="mt-1.5 block text-sm text-text no-underline hover:text-accent-text">
                    {i.title}{hub.projects.length > 1 && <span className="block text-xs text-soft">{projectName(i.project_id)}</span>}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </Block>
        <Block title="Open tickets" action={<button className={textLink} onClick={() => go('support')}>Support</button>}>
          {hub.tickets.length === 0 ? <p className="text-sm text-muted">No open tickets.</p> : <TicketList tickets={hub.tickets.slice(0, 6)} />}
        </Block>
        <Block title="Latest updates">
          {hub.updates.length === 0 ? <p className="text-sm text-muted">Notes and decisions from their projects show here.</p> : <UpdateList rows={hub.updates} />}
        </Block>
        <Block title="Websites" action={<button className={textLink} onClick={() => go('access')}>Websites and logins</button>}>
          <SiteList sites={hub.sites} />
        </Block>
      </div>
    </div>
  )
}

function ProjectsTab({ hub, clientId }: { hub: Hub; clientId: string }) {
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  return (
    <Block title="Projects" action={<button className="btn-ghost" onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : 'New project'}</button>}>
      {adding && (
        <div className="mb-5 rounded-xl border border-line p-4">
          <ProjectForm project={null} clientId={clientId} onSaved={(id) => navigate(`/app/projects/${id}`)} />
        </div>
      )}
      {hub.projects.length === 0 && <p className="text-sm text-muted">No projects yet.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5">
        {hub.projects.map((p) => <ProjectCard key={p.id} p={p} open={hub.items.filter((i) => i.project_id === p.id)} />)}
      </div>
    </Block>
  )
}

function SupportTab({ hub, clientId, onChange }: { hub: Hub; clientId: string; onChange: () => void }) {
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="[&>div]:border-t-0 [&>div]:pt-0"><ClientSupport clientId={clientId} /></div>
      <Block title="Open team tasks" action={<button className="btn-ghost" onClick={() => setEditing(editing ? null : 'new')}>{editing ? 'Close' : 'Add a task'}</button>}>
        {editing && (
          <div className="mb-4">
            <TaskForm key={editing === 'new' ? 'new' : editing.id} task={editing === 'new' ? null : editing} clientId={clientId} onDone={() => { setEditing(null); onChange() }} />
          </div>
        )}
        {hub.tasks.length === 0 && <p className="text-sm text-muted">No open tasks for this client.</p>}
        <div className="flex flex-col gap-2">
          {hub.tasks.map((t) => <TaskCard key={t.id} task={t} showAssignee onOpen={() => setEditing(t)} onChange={onChange} />)}
        </div>
      </Block>
    </div>
  )
}

function SiteList({ sites }: { sites: Site[] }) {
  if (sites.length === 0) return <p className="text-sm text-muted">No websites connected.</p>
  return (
    <ul className="divide-y divide-line">
      {sites.map((s) => (
        <li key={s.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 truncate font-medium">{s.name}</span>
          {s.url && /^https?:\/\//i.test(s.url) && (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1.5 text-accent-text no-underline hover:underline">
              Open site<ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}

function AccessTab({ hub, clientId, isAdmin, onChange }: { hub: Hub; clientId: string; isAdmin: boolean; onChange: () => void }) {
  const navigate = useNavigate()
  const vault = `/app/logins?client=${clientId}`
  return (
    <div className="flex flex-col gap-8">
      <Block title="Websites" action={<Link to="/app/websites" className={textLink}>Manage websites</Link>}><SiteList sites={hub.sites} /></Block>
      <Block title="Logins" action={<Link to={vault} className={textLink}>{hub.vaultOpen ? 'Add or edit in the vault' : 'Open the vault'}</Link>}>
        {hub.logins.length === 0 && <p className="text-sm text-muted">No logins saved for this client.</p>}
        {/* Same rows as the vault: showing a password still checks your access and is logged */}
        {hub.logins.map((l) => <LoginRow key={l.id} login={l} open={hub.vaultOpen} isAdmin={isAdmin} onEdit={() => navigate(vault)} onDeleted={onChange} />)}
      </Block>
    </div>
  )
}

function BusinessTab({ hub, finance, isAdmin }: { hub: Hub; finance: boolean; isAdmin: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <Block title="Deals" action={<Link to="/app/pipeline" className={textLink}>CRM pipeline</Link>}>
        {hub.deals.length === 0 && <p className="text-sm text-muted">No deals for this client.</p>}
        <ul className="divide-y divide-line">
          {hub.deals.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
              <span className="min-w-0"><span className="font-medium">{d.company}</span>
                {d.next_step && <span className="block text-xs text-muted">Next: {d.next_step}{d.next_step_on && `, ${shortDate(d.next_step_on)}`}</span>}</span>
              <span className="flex items-center gap-3"><b className="tabular-nums">{rand(Number(d.amount))}</b><span className="pill bg-raised text-soft">{DEAL_STAGE[d.stage] ?? d.stage}</span></span>
            </li>
          ))}
        </ul>
      </Block>
      {finance && (
        <>
          <Block title="Quotes and invoices" action={<Link to="/app/finance" className={textLink}>Finance</Link>}>
            {hub.docs.length === 0 && <p className="text-sm text-muted">No quotes or invoices yet.</p>}
            <ul className="divide-y divide-line">
              {hub.docs.map((d) => {
                const status = docStatus(d)
                const name = `${d.number ?? 'Draft'}${d.title ? ` ${d.title}` : ''}`
                return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                    <span className="min-w-0">
                      {isAdmin ? <Link to={`/print/doc/${d.id}`} className="font-medium text-text no-underline hover:text-accent-text">{name}</Link> : <span className="font-medium">{name}</span>}
                      <span className="block text-xs text-muted">{d.kind === 'quote' ? 'Quote' : 'Invoice'}, {shortDate(d.issue_date)}</span>
                    </span>
                    <span className="flex items-center gap-3"><b className="tabular-nums">{rand(hub.totals.get(d.id) ?? 0)}</b><span className={`pill ${STATUS_TONE[status]}`}>{STATUS_TEXT[status]}</span></span>
                  </li>
                )
              })}
            </ul>
          </Block>
          <Block title="Vendors and subscriptions" action={<Link to="/app/vendors" className={textLink}>All vendors</Link>}>
            {hub.vendors.length === 0 && <p className="text-sm text-muted">Nothing is paid to a vendor for this client.</p>}
            <ul className="divide-y divide-line">
              {hub.vendors.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                  <span><span className="font-medium">{v.name}</span>{v.purpose && <span className="block text-xs text-muted">{v.purpose}</span>}</span>
                  <span className="text-right">{v.currency} {v.cost} {v.billing_cycle}{v.renewal_date && <span className="block text-xs text-muted">Renews {shortDate(v.renewal_date)}</span>}</span>
                </li>
              ))}
            </ul>
          </Block>
        </>
      )}
    </div>
  )
}
