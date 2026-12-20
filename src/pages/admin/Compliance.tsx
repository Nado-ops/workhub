import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { personName, useTeam } from '../../lib/team'
import { shortDate, todayISO } from '../../lib/format'
import Tabs from '../../components/Tabs'
import { ArrowUpRight } from 'lucide-react'

type Contact = { id: string; authority: string; full_name: string | null; job_title: string | null; email: string | null; phone: string | null; website: string | null; notes: string | null; archived: boolean }
type Status = 'pending' | 'in_progress' | 'verified' | 'not_applicable' | 'archived'
type Requirement = { id: string; title: string; category: string; description: string | null; source_url: string | null; evidence_url: string | null; contact_id: string | null; client_id: string | null; project_id: string | null; owner_id: string | null; due_on: string | null; review_on: string | null; status: Status }
type Choice = { id: string; name: string }
const STATUS: Record<Status, string> = { pending: 'Pending', in_progress: 'In progress', verified: 'Verified', not_applicable: 'Not applicable', archived: 'Archived' }
const open = (r: Requirement) => r.status === 'pending' || r.status === 'in_progress'
const activeReview = (r: Requirement) => r.status !== 'archived' && r.status !== 'not_applicable'
const overdue = (r: Requirement) => (open(r) && !!r.due_on && r.due_on < todayISO()) || (activeReview(r) && !!r.review_on && r.review_on < todayISO())
const soon = (r: Requirement) => !overdue(r) && ((open(r) && !!r.due_on && r.due_on <= todayISO(30)) || (activeReview(r) && !!r.review_on && r.review_on <= todayISO(30)))
const url = (s: string | null) => { try { const u = new URL(s ?? ''); return ['https:', 'http:'].includes(u.protocol) ? u.href : null } catch { return null } }

export default function Compliance() {
  const [requirements, setRequirements] = useState<Requirement[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [clients, setClients] = useState<Choice[]>([])
  const [projects, setProjects] = useState<Choice[]>([])
  const [tab, setTab] = useState<'requirements' | 'contacts'>('requirements')
  const [edit, setEdit] = useState<Requirement | Contact | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('active')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const team = useTeam()
  async function load() {
    setLoading(true); setError('')
    const result = await Promise.all([
      supabase.from('regulatory_requirements').select('*').order('due_on', { nullsFirst: false }),
      supabase.from('regulatory_contacts').select('*').order('authority'),
      supabase.from('clients').select('id,name').order('name'),
      supabase.from('projects').select('id,name').order('name'),
    ])
    const failure = result.find(r => r.error)?.error
    if (failure) setError(failure.message)
    setRequirements((result[0].data ?? []) as Requirement[]); setContacts((result[1].data ?? []) as Contact[])
    setClients((result[2].data ?? []) as Choice[]); setProjects((result[3].data ?? []) as Choice[])
    setLoading(false)
  }
  useEffect(() => { void load() }, [])
  const contactName = (id: string | null) => contacts.find(c => c.id === id)?.authority ?? 'No contact'
  const scope = (r: Requirement) => r.project_id ? projects.find(x => x.id === r.project_id)?.name ?? 'Project unavailable' : r.client_id ? clients.find(x => x.id === r.client_id)?.name ?? 'Client unavailable' : 'Internal'
  const matches = (...values: (string | null)[]) => values.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const shown = requirements.filter(r => (filter === 'all' || (filter === 'active' ? r.status !== 'archived' : filter === 'open' ? open(r) : filter === 'overdue' ? overdue(r) : filter === 'soon' ? soon(r) : r.status === filter)) && matches(r.title, r.category, r.description, scope(r), contactName(r.contact_id)))
  const shownContacts = contacts.filter(c => (filter === 'all' || !c.archived) && matches(c.authority, c.full_name, c.job_title, c.email))
  const done = () => { setEdit(null); void load() }
  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-end justify-between gap-3 pt-2"><div><h1 className="text-2xl font-semibold">Compliance</h1><p className="mt-1 text-sm text-muted">Regulatory obligations, deadlines, evidence and official contacts.</p></div><button className="btn-primary" onClick={() => setEdit(edit === 'new' ? null : 'new')}>+ New {tab === 'requirements' ? 'requirement' : 'contact'}</button></div>
    {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{([['Open', requirements.filter(open).length, 'open'], ['Overdue', requirements.filter(overdue).length, 'overdue'], ['Due within 30 days', requirements.filter(soon).length, 'soon'], ['Verified', requirements.filter(r => r.status === 'verified').length, 'verified']] as const).map(([title, count, key]) => <button className="card p-4 text-left hover:border-line-2" key={key} onClick={() => { setTab('requirements'); setFilter(key); setEdit(null) }}><p className="text-xs text-muted">{title}</p><p className="mt-1 text-2xl font-semibold">{count}</p></button>)}</div>
    <div className="card overflow-hidden"><Tabs value={tab} onChange={v => { setTab(v); setFilter('active'); setEdit(null); setQuery('') }} tabs={[{ key: 'requirements', label: 'Requirements' }, { key: 'contacts', label: 'Regulatory contacts' }]} />
      <div className="flex flex-wrap gap-3 p-4"><input className="input flex-1" type="search" aria-label="Search records" placeholder="Search…" value={query} onChange={e => setQuery(e.target.value)} /><select className="input w-auto" aria-label="Filter records" value={filter} onChange={e => setFilter(e.target.value)}><option value="active">Active records</option><option value="all">All records</option>{tab === 'requirements' && <><option value="open">Open requirements</option><option value="overdue">Overdue</option><option value="soon">Due within 30 days</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</>}</select></div>
    </div>
    {edit && (tab === 'requirements' ? <RequirementForm key={edit === 'new' ? 'new' : edit.id} row={edit === 'new' ? null : edit as Requirement} contacts={contacts} clients={clients} projects={projects} team={team} onDone={done} onCancel={() => setEdit(null)} /> : <ContactForm key={edit === 'new' ? 'new' : edit.id} row={edit === 'new' ? null : edit as Contact} onDone={done} onCancel={() => setEdit(null)} />)}
    {loading ? <p className="text-muted text-sm">Loading…</p> : tab === 'requirements' ? <div className="grid gap-3 lg:grid-cols-2">{shown.map(r => <article key={r.id} className="card p-4 flex flex-col gap-2"><div className="flex justify-between gap-2"><div><p className="text-xs text-muted">{r.category} · {scope(r)}</p><h2 className="font-semibold">{r.title}</h2></div><span className={`pill self-start ${overdue(r) ? 'bg-danger-soft text-danger' : r.status === 'verified' ? 'bg-success-soft text-success' : 'bg-raised text-soft'}`}>{overdue(r) ? 'Overdue' : STATUS[r.status]}</span></div>{r.description && <p className="text-sm whitespace-pre-wrap text-soft">{r.description}</p>}<p className="text-xs text-muted">Owner: {personName(team.find(t => t.id === r.owner_id))} · {contactName(r.contact_id)}</p><p className="text-xs text-muted">Due: {r.due_on ? shortDate(r.due_on) : 'Not set'} · Review: {r.review_on ? shortDate(r.review_on) : 'Not set'}</p><div className="flex flex-wrap gap-2 items-center">{url(r.source_url) && <a className="text-sm text-accent-text" href={url(r.source_url)!} target="_blank" rel="noreferrer">Official source<ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" className="ml-0.5 inline" /></a>}{url(r.evidence_url) && <a className="text-sm text-accent-text" href={url(r.evidence_url)!} target="_blank" rel="noreferrer">Evidence<ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" className="ml-0.5 inline" /></a>}<button className="btn-ghost ml-auto" onClick={() => setEdit(r)}>Edit</button></div></article>)}{!shown.length && <p className="text-sm text-muted">No matching requirements. Add an obligation to start your register.</p>}</div> : <div className="grid gap-3 lg:grid-cols-2">{shownContacts.map(c => <article key={c.id} className="card p-4 flex flex-col gap-2"><div className="flex justify-between"><h2 className="font-semibold">{c.authority}</h2>{c.archived && <span className="pill bg-raised text-soft">Archived</span>}</div><p className="text-sm text-soft">{[c.full_name,c.job_title].filter(Boolean).join(' · ') || 'General enquiries'}</p><p className="text-sm break-words">{c.email || 'No email'}{c.phone && ` · ${c.phone}`}</p>{c.notes && <p className="text-sm whitespace-pre-wrap text-muted">{c.notes}</p>}<div className="flex items-center justify-between">{url(c.website) && <a className="text-accent-text text-sm" href={url(c.website)!} target="_blank" rel="noreferrer">Official website<ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" className="ml-0.5 inline" /></a>}<button className="btn-ghost ml-auto" onClick={() => setEdit(c)}>Edit</button></div></article>)}{!shownContacts.length && <p className="text-sm text-muted">No matching regulatory contacts.</p>}</div>}
  </div>
}
function RequirementForm({row, contacts, clients, projects, team, onDone, onCancel}: {row: Requirement | null; contacts: Contact[]; clients: Choice[]; projects: Choice[]; team: ReturnType<typeof useTeam>; onDone: () => void; onCancel: () => void}) {
  const [f, setF] = useState({ title: row?.title ?? '', category: row?.category ?? 'General', description: row?.description ?? '', source_url: row?.source_url ?? '', evidence_url: row?.evidence_url ?? '', contact_id: row?.contact_id ?? '', scope: row?.project_id ? `p:${row.project_id}` : row?.client_id ? `c:${row.client_id}` : '', owner_id: row?.owner_id ?? '', due_on: row?.due_on ?? '', review_on: row?.review_on ?? '', status: row?.status ?? 'pending' })
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF(old => ({...old, [k]: v}))
  async function save(e: FormEvent) { e.preventDefault(); if (busy) return; setBusy(true); setError('')
    const {scope, ...fields} = f
    const payload = {...fields, title: f.title.trim(), contact_id: f.contact_id || null, owner_id: f.owner_id || null, due_on: f.due_on || null, review_on: f.review_on || null, client_id: scope.startsWith('c:') ? scope.slice(2) : null, project_id: scope.startsWith('p:') ? scope.slice(2) : null}
    const res = row ? await supabase.from('regulatory_requirements').update(payload).eq('id',row.id).select('id').single() : await supabase.from('regulatory_requirements').insert(payload).select('id').single()
    setBusy(false); if (res.error) setError(res.error.message); else onDone()
  }
  return <form className="card flex flex-wrap gap-3 p-5" onSubmit={save}><h2 className="basis-full font-semibold">{row ? 'Edit requirement' : 'New requirement'}</h2>
    {(['title','category','source_url','evidence_url','due_on','review_on'] as const).map(k => <label key={k} className="label flex-[1_1_220px]">{{title:'Requirement',category:'Category',source_url:'Official source URL',evidence_url:'Evidence URL',due_on:'Due date',review_on:'Review / renewal date'}[k]}<input className="input" required={k==='title'||k==='category'} type={k.endsWith('_on')?'date':k.endsWith('_url')?'url':'text'} value={f[k]} onChange={e=>set(k,e.target.value)} /></label>)}
    <label className="label basis-full">Requirement details / evidence needed<textarea className="input" rows={3} value={f.description} onChange={e=>set('description',e.target.value)}/></label>
    <label className="label flex-[1_1_220px]">Related to<select className="input" value={f.scope} onChange={e=>set('scope',e.target.value)}><option value="">Internal</option><optgroup label="Clients">{clients.map(c=><option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup><optgroup label="Projects">{projects.map(p=><option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup></select></label>
    <label className="label flex-[1_1_220px]">Regulatory contact<select className="input" value={f.contact_id} onChange={e=>set('contact_id',e.target.value)}><option value="">None</option>{contacts.filter(c=>!c.archived||c.id===f.contact_id).map(c=><option key={c.id} value={c.id}>{c.authority}{c.full_name?` – ${c.full_name}`:''}</option>)}</select></label>
    <label className="label flex-[1_1_220px]">Responsible team member<select className="input" value={f.owner_id} onChange={e=>set('owner_id',e.target.value)}><option value="">Unassigned</option>{team.map(t=><option key={t.id} value={t.id}>{personName(t)}</option>)}</select></label>
    <label className="label flex-[1_1_220px]">Status<select className="input" value={f.status} onChange={e=>set('status',e.target.value)}>{Object.entries(STATUS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <p className="basis-full text-xs text-muted">Verify applicability and evidence against the official source. Keep confidential evidence behind its own access controls.</p><button className="btn-primary" disabled={busy}>Save requirement</button><button className="btn-ghost" type="button" onClick={onCancel}>Cancel</button>{error && <p className="basis-full text-sm text-danger" role="alert">{error}</p>}
  </form>
}
function ContactForm({row,onDone,onCancel}: {row:Contact|null;onDone:()=>void;onCancel:()=>void}) {
  const [f,setF] = useState({authority:row?.authority??'',full_name:row?.full_name??'',job_title:row?.job_title??'',email:row?.email??'',phone:row?.phone??'',website:row?.website??'',notes:row?.notes??'',archived:row?.archived??false})
  const [error,setError]=useState('');const [busy,setBusy]=useState(false)
  async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');const res=row?await supabase.from('regulatory_contacts').update(f).eq('id',row.id).select('id').single():await supabase.from('regulatory_contacts').insert(f).select('id').single();setBusy(false);if(res.error)setError(res.error.message);else onDone()}
  return <form className="card flex flex-wrap gap-3 p-5" onSubmit={save}><h2 className="basis-full font-semibold">{row?'Edit regulatory contact':'New regulatory contact'}</h2>{(['authority','full_name','job_title','email','phone','website'] as const).map(k=><label key={k} className="label flex-[1_1_220px]">{{authority:'Regulatory body / organisation',full_name:'Contact name',job_title:'Position / department',email:'Email',phone:'Phone',website:'Official website'}[k]}<input className="input" type={k==='email'?'email':k==='website'?'url':k==='phone'?'tel':'text'} required={k==='authority'} value={f[k]} onChange={e=>setF(old=>({...old,[k]:e.target.value}))}/></label>)}<label className="label basis-full">Notes<textarea className="input" rows={3} value={f.notes} onChange={e=>setF(old=>({...old,notes:e.target.value}))}/></label><label className="basis-full flex gap-2 items-center text-sm"><input type="checkbox" checked={f.archived} onChange={e=>setF(old=>({...old,archived:e.target.checked}))}/>Archived (keep history)</label><button className="btn-primary" disabled={busy}>Save contact</button><button className="btn-ghost" type="button" onClick={onCancel}>Cancel</button>{error&&<p className="basis-full text-sm text-danger" role="alert">{error}</p>}</form>
}
