import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ExternalLink, Lock, Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { canDo, useAuth } from '../../auth/AuthProvider'
import type { Client, Doc, DocTotals, Ticket } from '../../lib/types'
import type { Site } from '../../lib/cms'
import { docStatus, STATUS_TEXT, STATUS_TONE } from '../../lib/finance'
import { rand, shortDate } from '../../lib/format'
import { blockedBy, UPDATE_SELECT, type ProjectUpdate } from '../../lib/projects'
import { inView, NOT_LINKED, planYears, useCampuses, type Asset, type Campus, type CampusView, type PlanItem } from '../../lib/campuses'
import CampusTag from '../../components/CampusTag'
import ClientAssets, { byArea } from '../../components/ClientAssets'
import ClientPlan from '../../components/ClientPlan'
import ClientPulse from '../../components/ClientPulse'
import AddPlace from '../../components/AddPlace'
import { capital, siteWord, SiteWordContext, useSiteWord } from '../../lib/siteWord'
import Tabs from '../../components/Tabs'
import ClientCampuses from '../../components/ClientCampuses'
import ClientSupport from '../../components/ClientSupport'
import type { ProjectItem } from '../../components/ProjectChecklist'
import { UpdateList } from '../../components/ProjectUpdates'
import { ClientForm, ClientPeople, RemoveClient, type Person } from './Clients'
import { LoginRow, type Login } from './Logins'
import { ProjectCard, ProjectForm, type ProjectRow } from './Projects'
import { TicketList } from './ProjectPage'
import { TASK_SELECT, TaskCard, TaskForm, type Task } from './Tasks'

const TABS = ['overview', 'projects', 'support', 'infrastructure', 'plan', 'people', 'access', 'business', 'details'] as const
type Tab = (typeof TABS)[number]

interface DealRow { id: string; company: string; stage: string; amount: number; next_step: string | null; next_step_on: string | null }
interface VendorRow { id: string; name: string; purpose: string | null; cost: number; currency: string; billing_cycle: string; renewal_date: string | null; campus_id?: string | null }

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
  people: Person[]
  assets: Asset[]
  plan: PlanItem[]
  profileReady: boolean // false while the infrastructure and plan tables can't be opened (migrations 038 and 039)
  profileError: string | null // the database's own words, so the message on the page says what is really wrong
}

const DEAL_STAGE: Record<string, string> = {
  lead: 'Lead', contacted: 'Contacted', proposal_sent: 'Proposal sent', negotiation: 'Negotiation', won: 'Won', lost: 'Lost',
}

/**
 * One client, everything in one place: projects, support, infrastructure, 5-year plan, people, websites, logins and money.
 * A client with several campuses stays one client: the campus bar narrows the whole page to one campus (?campus= in the address).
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
  const { campuses, reload: reloadCampuses } = useCampuses(id)
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    const [client, projects, tickets, tasks, sites, logins, access, deals, docs, vendors, people, assets, plan] = await Promise.all([
      supabase.from('clients').select('*').eq('id', id).maybeSingle(),
      supabase.from('projects').select('*, client:clients(name), extras(*)').eq('client_id', id).order('created_at', { ascending: false }),
      supabase.from('tickets').select('*').eq('client_id', id).not('status', 'in', '(resolved,closed)').order('created_at', { ascending: false }),
      supabase.from('tasks').select(TASK_SELECT).eq('client_id', id).neq('status', 'done').order('due_on', { nullsFirst: false }),
      supabase.from('sites').select('*').eq('client_id', id).order('name'),
      supabase.from('credentials').select('*, client:clients(name)').eq('client_id', id).order('label'),
      supabase.rpc('my_vault_until'),
      supabase.from('deals').select('id, company, stage, amount, next_step, next_step_on').eq('client_id', id).order('created_at', { ascending: false }),
      finance ? supabase.from('documents').select('*').eq('client_id', id).order('created_at', { ascending: false }) : null,
      finance ? supabase.from('vendors').select('*').eq('client_id', id).eq('status', 'active').order('name') : null,
      supabase.from('contacts').select('*').eq('client_id', id).order('is_primary', { ascending: false }).order('full_name'),
      supabase.from('client_assets').select('*').eq('client_id', id).order('name'),
      supabase.from('client_plans').select('*').eq('client_id', id).order('year').order('created_at'),
    ])
    const failed = [client, projects, tickets, tasks, sites, logins, deals, docs, vendors, people].find((r) => r?.error)
    setError(failed?.error?.message ?? null)

    const projectRows = (projects.data as ProjectRow[] | null) ?? []
    const docRows = (docs?.data as Doc[] | null) ?? []
    const projectIds = projectRows.map((p) => p.id)
    // Second round: things that hang off the projects and documents (empty until migration 035 is run)
    const [items, updates, totals] = await Promise.all([
      projectIds.length ? supabase.from('project_items').select('*').in('project_id', projectIds).neq('status', 'done').order('position') : null,
      projectIds.length ? supabase.from('project_updates').select(UPDATE_SELECT).in('project_id', projectIds).order('happened_on', { ascending: false }).order('created_at', { ascending: false }).limit(60) : null,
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
      people: (people.data as Person[] | null) ?? [],
      assets: (assets.data as Asset[] | null) ?? [],
      plan: (plan.data as PlanItem[] | null) ?? [],
      profileReady: !assets.error && !plan.error,
      profileError: (assets.error ?? plan.error)?.message ?? null,
    })
  }, [id, finance])
  useEffect(() => { load() }, [load])

  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'overview'
  // replace: clicking through tabs doesn't pile up in the history, so Back leaves the page in one go
  const show = (t: Tab, campus: CampusView) => {
    const next: Record<string, string> = {}
    if (campus) next.campus = campus
    if (t !== 'overview') next.tab = t
    setParams(next, { replace: true })
  }
  // The campus being looked at. An old or wrong link falls back to the whole client.
  const wanted = params.get('campus')
  const view: CampusView = wanted && (wanted === NOT_LINKED || campuses.some((c) => c.id === wanted)) ? wanted : null
  const campus = campuses.find((c) => c.id === view)
  const go = (t: Tab) => show(t, view)

  // Everything below works on this: the whole client, or only what belongs to the chosen campus
  const seen = useMemo(() => (hub ? narrow(hub, view) : null), [hub, view])
  const notLinked = useMemo(() => {
    if (!hub || campuses.length === 0) return 0
    const n = narrow(hub, NOT_LINKED)
    return n.projects.length + n.tickets.length + n.tasks.length + n.sites.length + n.logins.length + n.people.length + n.assets.length + n.plan.length + n.vendors.length
  }, [hub, campuses])

  if (!hub || !seen) return <p className="pt-4 text-sm text-muted">Loading client…</p>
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

  const word = siteWord(client.site_word)

  return (
    <SiteWordContext value={word}>
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <Link to="/app/clients" className="inline-flex min-h-8 items-center gap-1 text-sm text-soft no-underline hover:text-accent-text">
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />All clients
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-balance text-2xl font-semibold">{campus ? campus.name : client.name}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
              {campus && <span>{capital(word.one)} of {client.name}</span>}
              {client.plan && <span>{client.plan}</span>}
              {Number(client.monthly_fee) > 0 && <span>{rand(Number(client.monthly_fee))} a month</span>}
              {client.archived_at && <span className="text-warn">Archived {shortDate(client.archived_at)}</span>}
              {client.is_private && <span className="inline-flex items-center gap-1 text-muted"><Lock size={13} strokeWidth={1.75} aria-hidden="true" />Private: only you can see this client</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && campuses.length === 0 && <button className="btn-ghost" onClick={() => setAdding(true)}>Add a campus, shop or branch</button>}
            <Link to={`/app/report?client=${client.id}`} className="btn-ghost no-underline">Monthly report</Link>
            <Link to={`/app/work-report?client=${client.id}`} className="btn-ghost no-underline">Work done</Link>
          </div>
        </div>
      </header>

      {/* Only clients with campuses get this bar, so a client with one site stays simple */}
      {campuses.length > 0 && (
        <nav aria-label={capital(word.many)} className="flex flex-wrap items-center gap-2">
          <CampusButton on={view === null} onClick={() => show(tab, null)}>All {word.many}</CampusButton>
          {campuses.map((c) => <CampusButton key={c.id} on={view === c.id} onClick={() => show(tab, c.id)}>{c.name}</CampusButton>)}
          {notLinked > 0 && <CampusButton on={view === NOT_LINKED} onClick={() => show('overview', NOT_LINKED)}>Not linked yet <span className="tabular-nums">({notLinked})</span></CampusButton>}
          {isAdmin && <button className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 px-2 text-sm text-accent-text hover:underline" onClick={() => setAdding(true)}><Plus size={15} strokeWidth={1.75} aria-hidden="true" />Add {word.add}</button>}
        </nav>
      )}
      {adding && <AddPlace client={client} count={campuses.length} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reloadCampuses(); load() }} />}

      {error && <p className="text-sm text-danger">{error}</p>}
      {!hub.profileReady && isAdmin && <p className="text-sm text-warn">Infrastructure and the 5-year plan can’t be opened. Run migrations 038 and 039 in the Supabase SQL Editor, then refresh. The database says: {hub.profileError}</p>}

      <div className="card overflow-clip">
        <Tabs sticky value={tab} onChange={go} tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'projects', label: 'Projects', count: seen.projects.length },
          { key: 'support', label: 'Support and tasks', count: seen.tickets.length + seen.tasks.length },
          ...(hub.profileReady ? [{ key: 'infrastructure' as const, label: 'Infrastructure', count: seen.assets.length }, { key: 'plan' as const, label: '5-year plan', count: seen.plan.length }] : []),
          { key: 'people', label: 'People', count: seen.people.length },
          { key: 'access', label: 'Websites and logins', count: seen.sites.length + seen.logins.length },
          { key: 'business', label: finance ? 'Deals and money' : 'Deals', count: seen.deals.length + seen.docs.length + seen.vendors.length },
          { key: 'details', label: 'Details' },
        ]} />
        <div className="p-4 sm:p-5">
          {tab === 'overview' && view === NOT_LINKED && <NotLinked hub={seen} campuses={campuses} onChange={load} />}
          {tab === 'overview' && view !== NOT_LINKED && <Overview clientId={client.id} whole={hub} hub={seen} campuses={campuses} view={view} go={go} openCampus={(c) => show('overview', c)} />}
          {tab === 'projects' && <ProjectsTab hub={seen} clientId={client.id} campusId={campus?.id} />}
          {tab === 'support' && <SupportTab hub={seen} clientId={client.id} view={view} campusId={campus?.id} onChange={load} />}
          {tab === 'infrastructure' && <ClientAssets clientId={client.id} assets={seen.assets} campuses={campuses} view={view} onChange={load} />}
          {tab === 'plan' && <ClientPlan clientId={client.id} items={seen.plan} campuses={campuses} view={view} onChange={load} />}
          {tab === 'people' && <ClientPeople clientId={client.id} campuses={hub.profileReady ? campuses : []} view={view} onChange={load} />}
          {tab === 'access' && <AccessTab hub={seen} clientId={client.id} campuses={hub.profileReady ? campuses : []} isAdmin={isAdmin} onChange={load} />}
          {tab === 'business' && <BusinessTab hub={seen} campuses={hub.profileReady ? campuses : []} oneCampus={view !== null} finance={finance} isAdmin={isAdmin} onChange={load} />}
          {tab === 'details' && (
            <div className="flex flex-col gap-5">
              <ClientForm key={client.id} client={client} onSaved={load} />
              <ClientCampuses clientId={client.id} onChange={() => { reloadCampuses(); load() }} />
              <RemoveClient client={client} onDone={() => navigate('/app/clients')} />
            </div>
          )}
        </div>
      </div>
    </div>
    </SiteWordContext>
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

/** The same page data, but only what belongs to one campus. Tasks and checklist items follow their project. */
function narrow(hub: Hub, view: CampusView): Hub {
  if (view === null) return hub
  const campusOf = new Map(hub.projects.map((p) => [p.id, p.campus_id ?? null]))
  const mine = (row: { campus_id?: string | null }) => inView(view, row.campus_id)
  const viaProject = (row: { project_id: string }) => inView(view, campusOf.get(row.project_id))
  return {
    ...hub,
    projects: hub.projects.filter(mine),
    items: hub.items.filter(viaProject),
    updates: hub.updates.filter(viaProject),
    tickets: hub.tickets.filter(mine),
    tasks: hub.tasks.filter((t) => inView(view, t.campus_id ?? (t.project_id ? campusOf.get(t.project_id) : null))),
    sites: hub.sites.filter(mine),
    logins: hub.logins.filter(mine),
    vendors: hub.vendors.filter(mine),
    people: hub.people.filter(mine),
    assets: hub.assets.filter(mine),
    plan: hub.plan.filter(mine),
    // Deals, quotes and invoices belong to the client as a whole
    deals: [],
    docs: [],
  }
}

function CampusButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-pressed={on} onClick={onClick}
      className={`min-h-10 cursor-pointer rounded-xl border px-4 text-sm transition-colors ${on ? 'border-accent bg-white/[0.07] font-semibold text-text' : 'border-line text-soft hover:border-line-2 hover:text-text'}`}>
      {children}
    </button>
  )
}

/** The full picture of the client, or of one campus. */
function Overview({ clientId, whole, hub, campuses, view, go, openCampus }: {
  clientId: string; whole: Hub; hub: Hub; campuses: Campus[]; view: CampusView; go: (t: Tab) => void; openCampus: (id: string) => void
}) {
  const word = useSiteWord()
  const blocked = blockedBy(hub.items)
  const projectName = (id: string) => hub.projects.find((p) => p.id === id)?.name
  const active = hub.projects.filter((p) => p.status === 'active')
  const finished = hub.projects.filter((p) => p.status === 'done')
  const kit = hub.assets.filter((a) => a.status !== 'retired')
  const providers = [...new Map(kit.filter((a) => a.provider).map((a) => [a.provider!.toLowerCase(), a])).values()]
  const horizon = planYears()
  const coming = hub.plan.filter((i) => i.status !== 'done' && i.year >= horizon[0] - 1)
  return (
    <div className="flex flex-col gap-8">
      <ClientPulse clientId={clientId} view={view} openTickets={hub.tickets.length} projects={active} problems={kit.filter((a) => a.status === 'problem').length}
        plan={hub.plan} planReady={hub.profileReady} onPlan={() => go('plan')} />

      {view === null && campuses.length > 0 && (
        <Block title={capital(word.many)}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-3.5">
            {campuses.map((c) => <CampusCard key={c.id} campus={c} hub={narrow(whole, c.id)} onOpen={() => openCampus(c.id)} />)}
          </div>
        </Block>
      )}

      <Block title="Active projects" action={<button className={textLink} onClick={() => go('projects')}>{hub.projects.length ? 'All projects' : 'Start a project'}</button>}>
        {active.length === 0 && <p className="text-sm text-muted">No active projects.</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5">
          {active.map((p) => <ProjectCard key={p.id} p={p} open={hub.items.filter((i) => i.project_id === p.id)} />)}
        </div>
      </Block>

      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
        {hub.profileReady && (
          <Block title="Infrastructure" action={<button className={textLink} onClick={() => go('infrastructure')}>{kit.length ? 'All equipment' : 'Add equipment'}</button>}>
            {kit.length === 0 && <p className="text-sm text-muted">Internet, routers, phones and cameras show here once they are added.</p>}
            <dl className="divide-y divide-line">
              {byArea(kit, (a) => a.category).map(([area, list]) => (
                <div key={area} className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 py-2.5 text-sm">
                  <dt className="text-muted">{area}</dt>
                  <dd>
                    {list.map((a) => (
                      <span key={a.id} className="block">
                        {a.quantity > 1 && `${a.quantity} x `}{a.name}
                        {a.status === 'problem' && <span className="pill ml-2 bg-danger-soft text-danger">Problem</span>}
                        {a.status === 'planned' && <span className="pill ml-2 bg-info-soft text-info">Planned</span>}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </Block>
        )}
        <Block title="Who to contact" action={<button className={textLink} onClick={() => go('people')}>{hub.people.length ? 'All people' : 'Add a person'}</button>}>
          {hub.people.length + providers.length === 0 && <p className="text-sm text-muted">Contact people and providers show here.</p>}
          <ul className="divide-y divide-line">
            {hub.people.slice(0, 5).map((c) => (
              <li key={c.id} className="py-2.5 text-sm">
                <p className="font-medium">{c.full_name}{c.job_title && <span className="font-normal text-muted">, {c.job_title}</span>}</p>
                <Reach phone={c.phone} email={c.email} />
              </li>
            ))}
            {providers.map((a) => (
              <li key={a.id} className="py-2.5 text-sm">
                <p className="font-medium">{a.provider}<span className="font-normal text-muted">, {a.category.toLowerCase()} provider</span></p>
                {a.provider_contact && <p className="text-soft">{a.provider_contact}</p>}
              </li>
            ))}
          </ul>
        </Block>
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
        {hub.profileReady && (
          <Block title="5-year plan" action={<button className={textLink} onClick={() => go('plan')}>{hub.plan.length ? 'Whole plan' : 'Start the plan'}</button>}>
            {coming.length === 0 && <p className="text-sm text-muted">Nothing planned yet.</p>}
            <ul className="divide-y divide-line">
              {coming.slice(0, 6).map((i) => (
                <li key={i.id} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-2.5 text-sm"><b className="tabular-nums">{i.year}</b><span>{i.title}<span className="block text-xs text-muted">{i.area}</span></span></li>
              ))}
            </ul>
          </Block>
        )}
        <Block title="Finished projects">
          {finished.length === 0 && <p className="text-sm text-muted">Projects marked as done show here.</p>}
          <ul className="divide-y divide-line">
            {finished.map((p) => (
              <li key={p.id}><Link to={`/app/projects/${p.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm text-text no-underline hover:text-accent-text"><span className="min-w-0 truncate">{p.name}</span><span className="pill bg-success-soft text-success">Done</span></Link></li>
            ))}
          </ul>
        </Block>
        <Block title="Latest updates">
          {hub.updates.length === 0 ? <p className="text-sm text-muted">Notes and decisions from their projects show here.</p> : <UpdateList rows={hub.updates.slice(0, 5)} />}
        </Block>
        <Block title="Websites" action={<button className={textLink} onClick={() => go('access')}>Websites and logins</button>}>
          <SiteList sites={hub.sites} />
        </Block>
      </div>
    </div>
  )
}

/** Phone and email you can tap. */
function Reach({ phone, email }: { phone: string | null; email: string | null }) {
  if (!phone && !email) return null
  return (
    <p className="flex flex-wrap gap-x-4 text-soft">
      {phone && <a className="text-soft no-underline hover:text-accent-text" href={`tel:${phone.replace(/[^+\d]/g, '')}`}>{phone}</a>}
      {email && <a className="break-all text-soft no-underline hover:text-accent-text" href={`mailto:${email}`}>{email}</a>}
    </p>
  )
}

/** One campus on the client's overview: what is going on there, and a click opens it. */
function CampusCard({ campus, hub, onOpen }: { campus: Campus; hub: Hub; onOpen: () => void }) {
  const active = hub.projects.filter((p) => p.status === 'active').length
  const problems = hub.assets.filter((a) => a.status === 'problem').length
  const lead = hub.people[0]
  return (
    <button onClick={onOpen} className="flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border border-line bg-raised p-4 text-left text-sm transition-colors hover:border-accent">
      <span className="text-base font-semibold">{campus.name}</span>
      <span className="text-soft">{active} active {active === 1 ? 'project' : 'projects'}, {hub.tickets.length} open {hub.tickets.length === 1 ? 'ticket' : 'tickets'}</span>
      {lead && <span className="text-muted">{lead.full_name}{lead.phone && `, ${lead.phone}`}</span>}
      {problems > 0 && <span className="pill bg-danger-soft text-danger">{problems} {problems === 1 ? 'problem' : 'problems'} with equipment</span>}
    </button>
  )
}

/** Everything that doesn't say which campus it is for, with a picker to sort it out in one go. */
function NotLinked({ hub, campuses, onChange }: { hub: Hub; campuses: Campus[]; onChange: () => void }) {
  const word = useSiteWord()
  const rows = [
    ...hub.projects.map((p) => ({ kind: 'project' as const, id: p.id, name: p.name, what: 'Project' })),
    ...hub.tickets.map((t) => ({ kind: 'ticket' as const, id: t.id, name: t.title, what: 'Ticket' })),
    ...(hub.profileReady ? [
      ...hub.assets.map((a) => ({ kind: 'equipment' as const, id: a.id, name: a.name, what: a.category })),
      ...hub.people.map((c) => ({ kind: 'person' as const, id: c.id, name: c.full_name, what: 'Person' })),
      ...hub.sites.map((s) => ({ kind: 'website' as const, id: s.id, name: s.name, what: 'Website' })),
      ...hub.logins.map((l) => ({ kind: 'login' as const, id: l.id, name: l.label, what: 'Login' })),
      ...hub.vendors.map((v) => ({ kind: 'vendor' as const, id: v.id, name: v.name, what: 'Vendor' })),
      ...hub.tasks.map((t) => ({ kind: 'task' as const, id: t.id, name: t.title, what: 'Task' })),
      ...hub.plan.map((i) => ({ kind: 'plan' as const, id: i.id, name: i.title, what: `Plan ${i.year}` })),
    ] : []),
  ]
  return (
    <Block title="Not linked yet">
      <p className="mb-3 text-sm text-muted">Choose {word.add} and it moves to that page. Leave it here if it is for the whole client.</p>
      {rows.length === 0 && <p className="text-sm text-muted">Everything is linked.</p>}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm">
            <span className="min-w-0"><span className="font-medium">{r.name}</span><span className="block text-xs text-muted">{r.what}</span></span>
            <CampusTag kind={r.kind} id={r.id} name={r.name} value={null} campuses={campuses} onDone={onChange} />
          </li>
        ))}
      </ul>
    </Block>
  )
}

function ProjectsTab({ hub, clientId, campusId }: { hub: Hub; clientId: string; campusId?: string }) {
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  return (
    <Block title="Projects" action={<button className="btn-ghost" onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : 'New project'}</button>}>
      {adding && (
        <div className="mb-5 rounded-xl border border-line p-4">
          <ProjectForm project={null} clientId={clientId} campusId={campusId} onSaved={(id) => navigate(`/app/projects/${id}`)} />
        </div>
      )}
      {hub.projects.length === 0 && <p className="text-sm text-muted">No projects yet.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3.5">
        {hub.projects.map((p) => <ProjectCard key={p.id} p={p} open={hub.items.filter((i) => i.project_id === p.id)} />)}
      </div>
    </Block>
  )
}

function SupportTab({ hub, clientId, view, campusId, onChange }: { hub: Hub; clientId: string; view: CampusView; campusId?: string; onChange: () => void }) {
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="[&>div]:border-t-0 [&>div]:pt-0"><ClientSupport clientId={clientId} view={view} /></div>
      <Block title="Open team tasks" action={<button className="btn-ghost" onClick={() => setEditing(editing ? null : 'new')}>{editing ? 'Close' : 'Add a task'}</button>}>
        {editing && (
          <div className="mb-4">
            <TaskForm key={editing === 'new' ? 'new' : editing.id} task={editing === 'new' ? null : editing} clientId={clientId} campusId={hub.profileReady ? campusId : undefined} onDone={() => { setEditing(null); onChange() }} />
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

function SiteList({ sites, tag }: { sites: Site[]; tag?: (s: Site) => ReactNode }) {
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
          {tag?.(s)}
        </li>
      ))}
    </ul>
  )
}

function AccessTab({ hub, clientId, campuses, isAdmin, onChange }: { hub: Hub; clientId: string; campuses: Campus[]; isAdmin: boolean; onChange: () => void }) {
  const navigate = useNavigate()
  const vault = `/app/logins?client=${clientId}`
  return (
    <div className="flex flex-col gap-8">
      <Block title="Websites" action={<Link to="/app/websites" className={textLink}>Manage websites</Link>}>
        <SiteList sites={hub.sites} tag={(s) => <CampusTag kind="website" id={s.id} name={s.name} value={s.campus_id} campuses={campuses} onDone={onChange} />} />
      </Block>
      <Block title="Logins" action={<Link to={vault} className={textLink}>{hub.vaultOpen ? 'Add or edit in the vault' : 'Open the vault'}</Link>}>
        {hub.logins.length === 0 && <p className="text-sm text-muted">No logins saved for this client.</p>}
        {/* Same rows as the vault: showing a password still checks your access and is logged */}
        {hub.logins.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-x-3 border-b border-line last:border-b-0">
            <div className="min-w-0 flex-[1_1_320px] [&>div]:border-b-0"><LoginRow login={l} open={hub.vaultOpen} isAdmin={isAdmin} onEdit={() => navigate(vault)} onDeleted={onChange} /></div>
            <CampusTag kind="login" id={l.id} name={l.label} value={l.campus_id} campuses={campuses} onDone={onChange} />
          </div>
        ))}
      </Block>
    </div>
  )
}

function BusinessTab({ hub, campuses, oneCampus, finance, isAdmin, onChange }: { hub: Hub; campuses: Campus[]; oneCampus: boolean; finance: boolean; isAdmin: boolean; onChange: () => void }) {
  const word = useSiteWord()
  return (
    <div className="flex flex-col gap-8">
      {oneCampus && <p className="text-sm text-muted">Deals, quotes and invoices are kept for the whole client. Choose All {word.many} to see them.</p>}
      {!oneCampus && <Block title="Deals" action={<Link to="/app/pipeline" className={textLink}>CRM pipeline</Link>}>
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
      </Block>}
      {finance && (
        <>
          {!oneCampus && <Block title="Quotes and invoices" action={<Link to="/app/finance" className={textLink}>Finance</Link>}>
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
          </Block>}
          <Block title="Vendors and subscriptions" action={<Link to="/app/vendors" className={textLink}>All vendors</Link>}>
            {hub.vendors.length === 0 && <p className="text-sm text-muted">Nothing is paid to a vendor for this client.</p>}
            <ul className="divide-y divide-line">
              {hub.vendors.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                  <span><span className="font-medium">{v.name}</span>{v.purpose && <span className="block text-xs text-muted">{v.purpose}</span>}</span>
                  <span className="text-right">{v.currency} {v.cost} {v.billing_cycle}{v.renewal_date && <span className="block text-xs text-muted">Renews {shortDate(v.renewal_date)}</span>}</span>
                  <CampusTag kind="vendor" id={v.id} name={v.name} value={v.campus_id} campuses={campuses} onDone={onChange} />
                </li>
              ))}
            </ul>
          </Block>
        </>
      )}
    </div>
  )
}
