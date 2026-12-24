import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { capital, useSiteWord } from '../lib/siteWord'
import { shortDate, todayISO } from '../lib/format'
import { AREAS, NOT_LINKED, type Asset, type Campus, type CampusView } from '../lib/campuses'

const STATUS: Record<Asset['status'], { label: string; tone: string }> = {
  working: { label: 'Working', tone: 'bg-success-soft text-success' },
  problem: { label: 'Problem', tone: 'bg-danger-soft text-danger' },
  planned: { label: 'Planned', tone: 'bg-info-soft text-info' },
  retired: { label: 'Retired', tone: 'bg-raised text-muted' },
}
// Suggestions while typing; anything else can be typed too
const COMMON = ['Fibre line', 'LTE backup line', 'MikroTik router', 'UniFi access point', 'Ruijie access point', 'Network switch', 'Cloud PBX', 'Desk phone', 'CCTV camera', 'Time and attendance clock', 'UPS', 'Server', 'Computer lab PC']

/** Group by area, in the order of AREAS. */
export function byArea<T>(rows: T[], area: (row: T) => string): [string, T[]][] {
  const names = [...new Set([...AREAS, ...rows.map(area)])]
  return names.map((n): [string, T[]] => [n, rows.filter((r) => area(r) === n)]).filter(([, list]) => list.length > 0)
}

/** Everything installed at the client or campus: internet, network, phones, cameras... with who supplies it. */
export default function ClientAssets({ clientId, assets, campuses, view, onChange }: {
  clientId: string; assets: Asset[]; campuses: Campus[]; view: CampusView; onChange: () => void
}) {
  const [editing, setEditing] = useState<Asset | 'new' | null>(null)
  const campusName = (id: string | null) => campuses.find((c) => c.id === id)?.name
  const done = () => { setEditing(null); onChange() }
  return (
    <section>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Infrastructure</h2>
          <p className="text-sm text-muted">What is installed, who supplies it and who to call. Passwords belong in the logins vault, not here.</p>
        </div>
        <button className="btn-ghost shrink-0" onClick={() => setEditing(editing ? null : 'new')}>{editing ? 'Close' : 'Add equipment'}</button>
      </div>
      {editing && <AssetForm key={editing === 'new' ? 'new' : editing.id} asset={editing === 'new' ? null : editing} clientId={clientId} campuses={campuses} view={view} onDone={done} />}
      {assets.length === 0 && !editing && <p className="text-sm text-muted">Nothing added yet. Start with the internet line, the routers and the phones.</p>}
      <div className="flex flex-col gap-6">
        {byArea(assets, (a) => a.category).map(([area, list]) => (
          <div key={area}>
            <h3 className="border-b border-line pb-2 font-semibold">{area}</h3>
            <ul className="divide-y divide-line">
              {list.map((a) => (
                <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-start">
                  <div className="min-w-0">
                    <p className="font-medium">{a.quantity > 1 && <span className="tabular-nums">{a.quantity} x </span>}{a.name}</p>
                    <p className="text-soft">{[a.model, a.location, view === null && campusName(a.campus_id)].filter(Boolean).join(', ')}</p>
                    {a.notes && <p className="mt-1 whitespace-pre-wrap text-muted">{a.notes}</p>}
                  </div>
                  <div className="min-w-0 text-soft">
                    {a.provider && <p><span className="font-medium text-text">{a.provider}</span>{a.account_ref && `, account ${a.account_ref}`}</p>}
                    {a.provider_contact && <p>{a.provider_contact}</p>}
                    {a.contract_ends && <p className={a.contract_ends < todayISO(60) ? 'text-warn' : ''}>Contract {a.contract_ends < todayISO() ? 'ended' : 'ends'} {shortDate(a.contract_ends)}</p>}
                  </div>
                  <div className="flex items-center gap-2 md:justify-end">
                    <span className={`pill ${STATUS[a.status].tone}`}>{STATUS[a.status].label}</span>
                    <button className="btn-ghost h-9" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}>Edit</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

function AssetForm({ asset, clientId, campuses, view, onDone }: { asset: Asset | null; clientId: string; campuses: Campus[]; view: CampusView; onDone: () => void }) {
  const word = useSiteWord()
  const [f, setF] = useState({
    category: asset?.category ?? 'Internet', name: asset?.name ?? '', quantity: String(asset?.quantity ?? 1), model: asset?.model ?? '',
    location: asset?.location ?? '', provider: asset?.provider ?? '', provider_contact: asset?.provider_contact ?? '', account_ref: asset?.account_ref ?? '',
    status: asset?.status ?? 'working', contract_ends: asset?.contract_ends ?? '', notes: asset?.notes ?? '',
    campus_id: asset ? asset.campus_id ?? '' : view && view !== NOT_LINKED ? view : '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }))
  const text = (v: string) => v.trim() || null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const row = {
      client_id: clientId, campus_id: f.campus_id || null, category: f.category, name: f.name.trim(), quantity: Math.max(1, Math.round(Number(f.quantity) || 1)),
      model: text(f.model), location: text(f.location), provider: text(f.provider), provider_contact: text(f.provider_contact),
      account_ref: text(f.account_ref), status: f.status, contract_ends: f.contract_ends || null, notes: text(f.notes),
    }
    const { error } = asset ? await supabase.from('client_assets').update(row).eq('id', asset.id) : await supabase.from('client_assets').insert(row)
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }
  async function remove() {
    if (!asset || !window.confirm(`Delete ${asset.name}? To keep a record, set it to Retired instead.`)) return
    const { error } = await supabase.from('client_assets').delete().eq('id', asset.id)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <form onSubmit={submit} className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-line p-4">
      <label className="label flex-[1_1_160px]">Area
        <select className="input" value={f.category} onChange={(e) => set('category', e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      <label className="label flex-[2_1_220px]">What is it
        <input className="input" required list="common-assets" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="MikroTik router" />
        <datalist id="common-assets">{COMMON.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className="label w-24">How many
        <input className="input" type="number" min="1" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} />
      </label>
      {campuses.length > 0 && (
        <label className="label flex-[1_1_170px]">{capital(word.one)}
          <select className="input" value={f.campus_id} onChange={(e) => set('campus_id', e.target.value)}>
            <option value="">No {word.one}</option>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="label flex-[1_1_200px]">Model or line speed
        <input className="input" value={f.model} onChange={(e) => set('model', e.target.value)} placeholder="CCR2004, or 200 Mbps" />
      </label>
      <label className="label flex-[1_1_200px]">Where is it
        <input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="Server room" />
      </label>
      <label className="label flex-[1_1_180px]">Provider
        <input className="input" value={f.provider} onChange={(e) => set('provider', e.target.value)} placeholder="Octotel" />
      </label>
      <label className="label flex-[1_1_220px]">Contact at the provider
        <input className="input" value={f.provider_contact} onChange={(e) => set('provider_contact', e.target.value)} placeholder="Name, phone or email" />
      </label>
      <label className="label flex-[1_1_170px]">Account or circuit number
        <input className="input" value={f.account_ref} onChange={(e) => set('account_ref', e.target.value)} />
      </label>
      <label className="label flex-[1_1_150px]">Contract ends
        <input className="input" type="date" value={f.contract_ends} onChange={(e) => set('contract_ends', e.target.value)} />
      </label>
      <label className="label flex-[1_1_140px]">Status
        <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
      </label>
      <label className="label basis-full">Notes
        <textarea className="input min-h-20 py-2" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </label>
      <button className="btn-primary" disabled={busy}>{asset ? 'Save changes' : 'Add'}</button>
      {asset && <button type="button" className="btn-ghost text-danger" onClick={remove}>Delete</button>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  )
}
