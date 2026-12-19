import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { deleteFile, uploadFile } from '../../lib/files'
import { timeAgo } from '../../lib/format'

/**
 * Project library (migration 029): one card for every app, site or tool we've built.
 * Admin adds and edits; staff read it to see what we can offer, and can press
 * "Request this software", which creates an internal request (tasks.kind = 'request').
 */

const KINDS = ['App', 'Website', 'Portal', 'Tool'] as const
const STATUSES = ['Idea', 'Building', 'Demo', 'Live', 'Paused'] as const
type Kind = (typeof KINDS)[number]
type Status = (typeof STATUSES)[number]

interface LibraryProject {
  id: string
  name: string
  kind: Kind
  status: Status
  summary: string
  write_up: string
  stack: string[]
  reusable: string
  live_url: string | null
  repo: string | null
  screenshot_path: string | null
  sort_order: number
  updated_at: string
}

// Colour for each status pill (tokens from src/index.css — no hard-coded colours)
const STATUS_STYLE: Record<Status, string> = {
  Live: 'bg-success-soft text-success',
  Demo: 'bg-info-soft text-info',
  Building: 'bg-warn-soft text-warn',
  Idea: 'bg-violet-soft text-violet',
  Paused: 'bg-raised text-muted',
}

const BUCKET = 'project-previews'
const SHOT_MAX_MB = 5
const SHOT_ACCEPT = 'image/png,image/jpeg,image/webp'

/** "Nado-ops/workhub" → GitHub link; a full https link is used as it is. */
function repoLink(repo: string): string | null {
  if (/^https:\/\//i.test(repo)) return repo
  if (/^[\w.-]+\/[\w.-]+$/.test(repo)) return `https://github.com/${repo}`
  return null // just a name (e.g. a private repo) — show it as text
}

/** Only allow real web links in href (blocks "javascript:" tricks). */
const safeUrl = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null)

export default function Library() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [projects, setProjects] = useState<LibraryProject[]>([])
  const [shots, setShots] = useState<Record<string, string>>({}) // screenshot path → short-lived link
  const [openId, setOpenId] = useState<string | 'new' | null>(null)
  const [editing, setEditing] = useState(false)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('library_projects').select('*').order('sort_order').order('name')
    if (error) setError(error.message)
    const list = (data as LibraryProject[] | null) ?? []
    setProjects(list)
    setLoading(false)

    // The bucket is private, so ask for links that work for one hour, all in one go
    const paths = list.map((p) => p.screenshot_path).filter((p): p is string => !!p)
    if (paths.length) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)
      const map: Record<string, string> = {}
      for (const s of signed ?? []) if (s.path && s.signedUrl) map[s.path] = s.signedUrl
      setShots(map)
    } else setShots({})
  }
  useEffect(() => { load() }, [])

  const q = search.trim().toLowerCase()
  const shown = useMemo(() => projects.filter((p) =>
    (!kind || p.kind === kind) && (!status || p.status === status) &&
    (!q || [p.name, p.summary, p.write_up, p.reusable, p.stack.join(' ')].join(' ').toLowerCase().includes(q)),
  ), [projects, kind, status, q])

  const current = openId && openId !== 'new' ? projects.find((p) => p.id === openId) ?? null : null
  const shotOf = (p: LibraryProject | null) => (p?.screenshot_path ? shots[p.screenshot_path] : undefined)

  // ----- Add / edit form -----
  if (isAdmin && (openId === 'new' || (current && editing))) {
    return (
      <ProjectForm
        key={current?.id ?? 'new'}
        project={current}
        shotUrl={shotOf(current)}
        onDone={async (id) => { setEditing(false); await load(); setOpenId(id) }}
      />
    )
  }

  // ----- One project, full write-up -----
  if (current) {
    return <ProjectDetail project={current} shotUrl={shotOf(current)} isAdmin={isAdmin} onBack={() => setOpenId(null)} onEdit={() => setEditing(true)} />
  }

  // ----- All projects -----
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Project library</h1>
          <p className="mt-1 text-sm text-muted">
            Everything we’ve built, in one place. Check here before starting something new — the part you need may already exist.
          </p>
        </div>
        {isAdmin && <button className="btn-primary" onClick={() => { setOpenId('new'); setEditing(true) }}>+ Add project</button>}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <input className="input flex-[1_1_220px]" type="search" placeholder="Search name, stack or reusable parts…" aria-label="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All types</option>
          {KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="input w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="card p-6 text-sm text-muted">
          {projects.length ? 'No projects match that search.' : isAdmin ? 'No projects yet. Add your first one.' : 'No projects have been added yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3">
          {shown.map((p) => (
            <button
              key={p.id}
              onClick={() => setOpenId(p.id)}
              className="card flex cursor-pointer flex-col overflow-hidden text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Preview name={p.name} url={shotOf(p)} />
              <span className="flex flex-1 flex-col gap-2 p-4">
                <span className="flex flex-wrap gap-1.5">
                  <span className="pill bg-accent-soft text-accent-text">{p.kind}</span>
                  <span className={`pill ${STATUS_STYLE[p.status]}`}>{p.status}</span>
                </span>
                <span className="text-lg font-semibold">{p.name}</span>
                <span className="text-sm text-muted">{p.summary}</span>
                {p.stack.length > 0 && <span className="mt-auto pt-1 text-xs text-muted">{p.stack.join(' · ')}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Screenshot, or a quiet grey box with the project's initials when there isn't one yet. */
function Preview({ name, url, large }: { name: string; url?: string; large?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  return (
    <span className={`block aspect-video w-full overflow-hidden bg-raised ${large ? 'rounded-xl border border-line' : 'border-b border-line'}`}>
      {url
        ? <img src={url} alt={`Screenshot of ${name}`} className="h-full w-full object-cover object-top" loading="lazy" />
        : <span className="grid h-full place-items-center text-3xl font-semibold text-muted" aria-hidden="true">{initials}</span>}
    </span>
  )
}

function ProjectDetail({ project: p, shotUrl, isAdmin, onBack, onEdit }: {
  project: LibraryProject; shotUrl?: string; isAdmin: boolean; onBack: () => void; onEdit: () => void
}) {
  const [asking, setAsking] = useState(false)
  const live = safeUrl(p.live_url)
  const repoHref = p.repo ? repoLink(p.repo) : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button className="btn-ghost h-9" onClick={onBack}>← All projects</button>
        <div className="flex flex-wrap gap-2">
          {!isAdmin && <button className="btn-primary" onClick={() => setAsking(true)}>Request this software</button>}
          {isAdmin && <button className="btn-ghost h-9" onClick={onEdit}>Edit</button>}
        </div>
      </div>

      <section className="card flex flex-wrap gap-6 p-6">
        <div className="min-w-0 flex-[1_1_380px]">
          <Preview name={p.name} url={shotUrl} large />
          {shotUrl && <a href={shotUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-accent-text">Open full size</a>}
        </div>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <div>
            <div className="flex flex-wrap gap-1.5">
              <span className="pill bg-accent-soft text-accent-text">{p.kind}</span>
              <span className={`pill ${STATUS_STYLE[p.status]}`}>{p.status}</span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold">{p.name}</h1>
            <p className="mt-1 text-soft">{p.summary}</p>
            <p className="mt-1 text-xs text-muted">Updated {timeAgo(p.updated_at)}</p>
          </div>

          {p.stack.length > 0 && (
            <div>
              <h2 className="text-xs tracking-widest text-muted uppercase">Built with</h2>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {p.stack.map((s) => <li key={s} className="pill bg-raised text-soft">{s}</li>)}
              </ul>
            </div>
          )}

          {(live || p.repo) && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {live && <a href={live} target="_blank" rel="noreferrer" className="text-accent-text">Open live site ↗</a>}
              {p.repo && (repoHref
                ? <a href={repoHref} target="_blank" rel="noreferrer" className="text-accent-text">Code: {p.repo} ↗</a>
                : <span className="text-muted">Code: {p.repo}</span>)}
            </div>
          )}
        </div>
      </section>

      {asking && <RequestForm project={p} onClose={() => setAsking(false)} />}

      <div className="flex flex-wrap items-start gap-4">
        <section className="card min-w-0 flex-[2_1_420px] p-6">
          <h2 className="font-semibold">About this project</h2>
          {/* whitespace-pre-wrap keeps line breaks exactly as typed */}
          <p className="mt-3 max-w-[70ch] text-[15px] leading-7 whitespace-pre-wrap text-soft">{p.write_up || 'No write-up yet.'}</p>
        </section>
        <section className="card min-w-0 flex-[1_1_280px] border-l-4 border-l-accent p-6">
          <h2 className="font-semibold">Reuse before you rebuild</h2>
          <p className="mt-1 text-xs text-muted">Parts of this project we can copy into the next one.</p>
          <ul className="mt-3 flex flex-col gap-1.5 text-sm text-soft">
            {splitReusable(p.reusable).map((r) => <li key={r} className="flex gap-2"><span className="text-accent-text" aria-hidden="true">•</span>{r}</li>)}
            {!p.reusable.trim() && <li className="text-muted">Nothing noted yet.</li>}
          </ul>
        </section>
      </div>
    </div>
  )
}

/** Reusable parts are typed one per line (or separated with ·). */
const splitReusable = (text: string) => [...new Set(text.split(/\n|·/).map((s) => s.trim()).filter(Boolean))]

/** Staff ask for a product for a client — this becomes a normal internal request on the Requests page. */
function RequestForm({ project, onClose }: { project: LibraryProject; onClose: () => void }) {
  const [forWho, setForWho] = useState('')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('tasks').insert({
      kind: 'request',
      category: 'Client work',
      title: `Software request: ${project.name} for ${forWho.trim()}`,
      description: [`Project library: ${project.name}`, details.trim()].filter(Boolean).join('\n\n'),
      assignee_id: null, // no assignee → admins are notified (notify_on_request, migration 026)
    })
    setBusy(false)
    if (error) setError(error.message)
    else setSent(true)
  }

  if (sent) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-success p-5">
        <p className="text-sm text-soft">Request sent. You’ll get a notification when it’s answered. You can follow it under Requests.</p>
        <button className="btn-ghost h-9" onClick={onClose}>Close</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="card flex flex-wrap items-end gap-3 p-5">
      <h2 className="basis-full font-semibold">Request {project.name}</h2>
      <label className="label flex-[1_1_240px]">Who is it for?
        <input className="input" required value={forWho} onChange={(e) => setForWho(e.target.value)} placeholder="Client or company name" />
      </label>
      <label className="label basis-full">What do they need? (optional)
        <textarea className="input h-28 py-3 leading-6" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Contact person, number of users, deadline, anything they asked for…" />
      </label>
      <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
      <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
      {error && <p className="basis-full text-sm text-danger">{error}</p>}
    </form>
  )
}

function ProjectForm({ project, shotUrl, onDone }: { project: LibraryProject | null; shotUrl?: string; onDone: (id: string | null) => void }) {
  const [name, setName] = useState(project?.name ?? '')
  const [kind, setKind] = useState<Kind>(project?.kind ?? 'App')
  const [status, setStatus] = useState<Status>(project?.status ?? 'Building')
  const [summary, setSummary] = useState(project?.summary ?? '')
  const [writeUp, setWriteUp] = useState(project?.write_up ?? '')
  const [stack, setStack] = useState(project?.stack.join(', ') ?? '')
  const [reusable, setReusable] = useState(splitReusable(project?.reusable ?? '').join('\n'))
  const [liveUrl, setLiveUrl] = useState(project?.live_url ?? '')
  const [repo, setRepo] = useState(project?.repo ?? '')
  const [sortOrder, setSortOrder] = useState(project?.sort_order ?? 100)
  const [newShot, setNewShot] = useState<File | null>(null)
  const [removeShot, setRemoveShot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const url = liveUrl.trim()
    if (url && !/^https?:\/\//i.test(url)) return setError('The live link must start with https://')
    setBusy(true)
    try {
      const row = {
        name: name.trim(), kind, status, summary: summary.trim(), write_up: writeUp.trim(),
        stack: [...new Set(stack.split(',').map((s) => s.trim()).filter(Boolean))],
        reusable: splitReusable(reusable).join('\n'),
        live_url: url || null, repo: repo.trim() || null, sort_order: sortOrder,
      }
      const res = project
        ? await supabase.from('library_projects').update(row).eq('id', project.id).select('id').single()
        : await supabase.from('library_projects').insert(row).select('id').single()
      if (res.error) throw new Error(res.error.message)
      const id = (res.data as { id: string }).id

      // Screenshot: upload the new one first, then tidy away the old file
      const old = project?.screenshot_path ?? null
      if (newShot) {
        if (!newShot.type.startsWith('image/')) throw new Error('The screenshot must be a PNG, JPG or WebP image.')
        const path = await uploadFile(BUCKET, id, newShot, SHOT_MAX_MB)
        const up = await supabase.from('library_projects').update({ screenshot_path: path }).eq('id', id)
        if (up.error) throw new Error(up.error.message)
        if (old) await deleteFile(BUCKET, old)
      } else if (removeShot && old) {
        const up = await supabase.from('library_projects').update({ screenshot_path: null }).eq('id', id)
        if (up.error) throw new Error(up.error.message)
        await deleteFile(BUCKET, old)
      }
      onDone(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!project || !window.confirm(`Delete "${project.name}" from the library?`)) return
    const { error } = await supabase.from('library_projects').delete().eq('id', project.id)
    if (error) return setError(error.message)
    if (project.screenshot_path) await deleteFile(BUCKET, project.screenshot_path)
    onDone(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <h1 className="text-2xl font-semibold">{project ? `Edit ${project.name}` : 'Add a project'}</h1>
        <p className="mt-1 text-sm text-muted">Your team can read this card. Never put passwords or keys here.</p>
      </div>
      <form onSubmit={submit} className="card flex flex-wrap items-end gap-3 p-6">
        <label className="label flex-[3_1_260px]">Name<input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="MBM Dine" /></label>
        <label className="label flex-[1_1_140px]">Type
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
        </label>
        <label className="label flex-[1_1_140px]">Status
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <label className="label basis-full">One-line summary (shown on the card)
          <input className="input" required maxLength={160} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Restaurant app: bookings, delivery and order-at-the-table." />
        </label>
        <label className="label basis-full">Write-up
          <textarea className="input h-48 py-3 leading-6" value={writeUp} onChange={(e) => setWriteUp(e.target.value)} placeholder="What it does, who it's for, what's finished and what's next." />
        </label>
        <label className="label flex-[1_1_300px]">Built with (separate with commas)
          <input className="input" value={stack} onChange={(e) => setStack(e.target.value)} placeholder="React, Supabase, Cloudflare Workers" />
        </label>
        <label className="label flex-[1_1_300px]">Reusable parts (one per line)
          <textarea className="input h-28 py-3 leading-6" value={reusable} onChange={(e) => setReusable(e.target.value)} placeholder={'Login and roles\nBooking pop-up'} />
        </label>
        <label className="label flex-[2_1_260px]">Live link<input className="input" type="url" value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://…" /></label>
        <label className="label flex-[1_1_200px]">GitHub repo<input className="input" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="Nado-ops/workhub" /></label>
        <label className="label w-28">Order<input className="input" type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value) || 0)} /></label>

        <div className="flex basis-full flex-wrap items-center gap-4">
          {shotUrl && !removeShot && !newShot && <img src={shotUrl} alt="Current screenshot" className="h-20 rounded-lg border border-line object-cover" />}
          <label className="label">Screenshot (PNG, JPG or WebP, up to {SHOT_MAX_MB} MB)
            <input type="file" accept={SHOT_ACCEPT} className="text-sm" onChange={(e) => { setNewShot(e.target.files?.[0] ?? null); setRemoveShot(false) }} />
          </label>
          {project?.screenshot_path && !newShot && (
            <label className="flex items-center gap-2 text-sm text-soft">
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={removeShot} onChange={(e) => setRemoveShot(e.target.checked)} /> Remove screenshot
            </label>
          )}
        </div>

        <div className="flex basis-full flex-wrap gap-2 pt-2">
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : project ? 'Save' : 'Add project'}</button>
          <button type="button" className="btn-ghost" onClick={() => onDone(project?.id ?? null)}>Cancel</button>
          {project && <button type="button" className="btn-ghost text-danger" onClick={remove}>Delete</button>}
        </div>
        {error && <p className="basis-full text-sm text-danger">{error}</p>}
      </form>
    </div>
  )
}
