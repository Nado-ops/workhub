import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { serverApi } from '../lib/api'
import { timeAgo } from '../lib/format'
import { useAuth } from '../auth/AuthProvider'

// Brand library (migration 029 + worker/brand.ts): brand guides and designs per brand.
// The files live in SharePoint; Work Hub lists them, uploads to them and hands out download links.
// Admins see every brand and decide, per brand, whether the team can see it ("Share with team").
// Staff see only shared brands: they can browse, download, upload and add folders, but not delete.
// Clients never see the library.

interface Brand { id: string; name: string; client_id: string | null; team_access: boolean; web_url: string | null; client: { name: string } | null }
interface Item { name: string; folder: boolean; size: number; modified: string; type: string | null; web_url: string | null }

// SharePoint wants upload pieces in multiples of 320 KB; 10 MB = 32 × 320 KB.
const CHUNK = 10 * 1024 * 1024

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** Send one file to SharePoint in 10 MB pieces, straight from the browser. */
async function uploadToSharePoint(uploadUrl: string, file: File, onProgress: (pct: number) => void) {
  for (let start = 0; start < file.size || start === 0; start += CHUNK) {
    const end = Math.min(start + CHUNK, file.size)
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes ${start}-${Math.max(end - 1, 0)}/${file.size}` },
      body: file.slice(start, end),
    })
    if (!res.ok) throw new Error(`SharePoint stopped the upload of ${file.name} (${res.status}).`)
    onProgress(file.size ? Math.round((end / file.size) * 100) : 100)
    if (end >= file.size) break
  }
}

export default function BrandLibrary() {
  const { profile } = useAuth()
  const admin = profile?.role === 'admin'
  const [brands, setBrands] = useState<Brand[]>([])
  const [ready, setReady] = useState<boolean | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('brand_folders').select('id, name, client_id, team_access, web_url, client:clients(name)').order('name')
    if (error) setError(error.message)
    const list = (data as unknown as Brand[] | null) ?? []
    setBrands(list)
    setPick((p) => p ?? list[0]?.id ?? null)
  }
  useEffect(() => {
    load()
    serverApi<{ ready: boolean }>('brand/status').then((s) => setReady(s.ready)).catch(() => setReady(false))
  }, [])

  const own = brands.filter((b) => !b.client_id)
  const clientBrands = brands.filter((b) => b.client_id)
  const current = brands.find((b) => b.id === pick) ?? null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Brand library</h1>
          <p className="mt-1 text-sm text-muted">
            Brand guides and designs for our own companies and our clients. The files are kept in SharePoint.
            {!admin && ' You see the brands an admin has shared with the team.'}
          </p>
        </div>
        {admin && <button className="btn-primary" disabled={!ready} onClick={() => setAdding(true)}>+ Add a brand</button>}
      </div>

      {admin && ready === false && (
        <div className="card border-warn/30 bg-warn-soft p-4 text-sm">
          <p className="font-semibold text-warn">SharePoint isn’t connected yet</p>
          <p className="mt-1 text-soft">Add the Microsoft secrets in Cloudflare (README → Brand library). Until then nothing can be uploaded or opened here.</p>
        </div>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {adding && <AddBrand onDone={(id) => { setAdding(false); if (id) { setPick(id) } load() }} />}

      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <aside className="card flex w-full flex-col gap-3 p-4 md:w-72">
          <BrandGroup title="Our companies" brands={own} pick={pick} onPick={setPick} empty="None yet." showShared={admin} />
          <BrandGroup title="Clients" brands={clientBrands} pick={pick} onPick={setPick} empty="No client brands yet." showShared={admin} />
        </aside>
        <div className="min-w-0 flex-1">
          {current
            ? <Files key={current.id} brand={current} admin={admin} onChanged={load} />
            : <div className="card p-6 text-sm text-muted">{admin ? 'Add your first brand to start the library.' : 'No brands have been shared with the team yet.'}</div>}
        </div>
      </div>
    </div>
  )
}

function BrandGroup({ title, brands, pick, onPick, empty, showShared }: {
  title: string; brands: Brand[]; pick: string | null; onPick: (id: string) => void; empty: string; showShared: boolean
}) {
  return (
    <div>
      <p className="px-2.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {brands.map((b) => (
          <li key={b.id}>
            <button onClick={() => onPick(b.id)} aria-current={pick === b.id}
              className={`w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-sm ${pick === b.id ? 'bg-hover font-semibold' : 'hover:bg-hover'}`}>
              {b.name}
              {b.client && b.client.name !== b.name && <span className="block text-xs font-normal text-muted">{b.client.name}</span>}
              {showShared && b.team_access && <span className="block text-xs font-normal text-muted">Shared with team</span>}
            </button>
          </li>
        ))}
        {brands.length === 0 && <li className="px-2.5 py-2 text-sm text-muted">{empty}</li>}
      </ul>
    </div>
  )
}

/** Admin: add a brand (makes its folder in SharePoint). */
function AddBrand({ onDone }: { onDone: (id: string | null) => void }) {
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? [])) }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const out = await serverApi<{ id: string }>('brand/create', { name: name.trim(), client_id: clientId || null })
      onDone(out.id)
    } catch (err) { setError(err instanceof Error ? err.message : 'Couldn’t add the brand.') }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="card flex flex-wrap items-end gap-3 p-5">
      <label className="label flex-[2_1_220px]">Brand name<input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nanotechnology IT Solutions" /></label>
      <label className="label flex-[2_1_220px]">Whose brand
        <select className="input" value={clientId} onChange={(e) => { setClientId(e.target.value); if (!name) setName(clients.find((c) => c.id === e.target.value)?.name ?? '') }}>
          <option value="">Our own company</option>
          {clients.map((c) => <option key={c.id} value={c.id}>Client: {c.name}</option>)}
        </select>
      </label>
      <button className="btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add brand'}</button>
      <button type="button" className="btn-ghost" onClick={() => onDone(null)}>Cancel</button>
      <p className="basis-full text-xs text-muted">A folder with this name is made in SharePoint. Only admins see it until you switch on “Share with team”.</p>
      {error && <p className="basis-full text-sm text-danger">{error}</p>}
    </form>
  )
}

/** The files of one brand, with sub-folders, upload and download. */
function Files({ brand, admin, onChanged }: { brand: Brand; admin: boolean; onChanged: () => void }) {
  const [path, setPath] = useState<string[]>([])
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const here = path.join('/')
  const at = (name: string) => [...path, name].join('/')

  async function load() {
    setError(null)
    try { setItems((await serverApi<{ items: Item[] }>('brand/list', { brand_id: brand.id, path: here })).items) }
    catch (e) { setItems([]); setError(e instanceof Error ? e.message : 'Couldn’t open the folder.') }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setItems(null); load() }, [here])

  async function download(name: string) {
    // Open the tab first (browsers block pop-ups opened after a wait), then point it at the file.
    const tab = window.open('', '_blank')
    try {
      const { url } = await serverApi<{ url: string }>('brand/download', { brand_id: brand.id, path: at(name) })
      if (tab) tab.location.href = url
      else window.location.href = url
    } catch (e) {
      tab?.close()
      setError(e instanceof Error ? e.message : 'Couldn’t open that file.')
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setError(null); setNote(null)
    try {
      for (const f of Array.from(files)) {
        setProgress(`${f.name}: starting…`)
        const { upload_url } = await serverApi<{ upload_url: string }>('brand/upload', { brand_id: brand.id, path: here, name: f.name })
        await uploadToSharePoint(upload_url, f, (pct) => setProgress(`${f.name}: ${pct}%`))
      }
      setNote(files.length === 1 ? 'File uploaded.' : `${files.length} files uploaded.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.') }
    setProgress(null)
    if (fileInput.current) fileInput.current.value = ''
    load()
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    setError(null); setNote(null)
    try { await fn(); setNote(done) } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.') }
    load()
  }

  const newFolder = () => {
    const name = window.prompt('Name of the new folder (e.g. Logos, Social media, Print)')
    if (name?.trim()) act(() => serverApi('brand/folder', { brand_id: brand.id, path: here, name: name.trim() }), `Folder “${name.trim()}” added.`)
  }
  const remove = (i: Item) =>
    window.confirm(`Delete “${i.name}”${i.folder ? ' and everything in it' : ''}? It goes to the SharePoint recycle bin, where it can be restored for 93 days.`) &&
    act(() => serverApi('brand/delete', { brand_id: brand.id, path: at(i.name) }), `“${i.name}” moved to the SharePoint recycle bin.`)

  async function share(on: boolean) {
    setError(null); setNote(null)
    const { error } = await supabase.from('brand_folders').update({ team_access: on }).eq('id', brand.id)
    if (error) setError(error.message)
    else { setNote(on ? 'The team can now see this brand.' : 'Only admins can see this brand now.'); onChanged() }
  }

  const crumbs = useMemo(() => [brand.name, ...path], [brand.name, path])

  return (
    <section className="card p-5" aria-label={`${brand.name} files`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <nav aria-label="Folder" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted">/</span>}
              {i < crumbs.length - 1
                ? <button className="accent-text hover:underline" onClick={() => setPath(path.slice(0, i))}>{c}</button>
                : <span className="font-semibold">{c}</span>}
            </span>
          ))}
        </nav>
        {(
          <div className="flex flex-wrap items-center gap-2">
            {admin && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-accent" checked={brand.team_access} onChange={(e) => share(e.target.checked)} />
                Share with team
              </label>
            )}
            <input ref={fileInput} type="file" multiple className="sr-only" id={`brand-upload-${brand.id}`} onChange={(e) => upload(e.target.files)} />
            <label htmlFor={`brand-upload-${brand.id}`} className={`btn-primary h-9 cursor-pointer ${progress ? 'pointer-events-none opacity-60' : ''}`}>Upload files</label>
            <button className="btn-ghost h-9" onClick={newFolder}>New folder</button>
            {brand.web_url && path.length === 0 && <a className="btn-ghost h-9" href={brand.web_url} target="_blank" rel="noreferrer">Open in SharePoint</a>}
          </div>
        )}
      </div>

      {progress && <p role="status" className="mt-3 text-sm text-soft">Uploading {progress}</p>}
      {note && <p role="status" className="mt-3 text-sm text-success">{note}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}

      <ul className="mt-4 divide-y divide-line border-t border-line">
        {items === null && <li className="py-3 text-sm text-muted">Loading…</li>}
        {items?.length === 0 && !error && <li className="py-3 text-sm text-muted">Empty. Upload the brand guide, logos and designs.</li>}
        {items?.map((i) => (
          <li key={i.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <button className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => (i.folder ? setPath([...path, i.name]) : download(i.name))}>
              <span className="block truncate font-medium">{i.folder ? '📁 ' : ''}{i.name}</span>
              <span className="block text-xs text-muted">{i.folder ? 'Folder' : sizeLabel(i.size)} · changed {timeAgo(i.modified)}</span>
            </button>
            <div className="flex flex-wrap gap-2">
              {!i.folder && <button className="btn-ghost h-8 px-3 text-xs" onClick={() => download(i.name)}>Download</button>}
              {i.web_url && <a className="btn-ghost h-8 px-3 text-xs" href={i.web_url} target="_blank" rel="noreferrer">Open in SharePoint</a>}
              {admin && <button className="btn-ghost h-8 px-3 text-xs text-danger" onClick={() => remove(i)}>Delete</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
