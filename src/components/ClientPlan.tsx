import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { rand } from '../lib/format'
import { AREAS, NOT_LINKED, type Campus, type CampusView, type PlanItem } from '../lib/campuses'

const STATUS: Record<PlanItem['status'], { label: string; tone: string }> = {
  planned: { label: 'Planned', tone: 'bg-raised text-soft' },
  doing: { label: 'Busy', tone: 'bg-info-soft text-info' },
  done: { label: 'Done', tone: 'bg-success-soft text-success' },
}

/** The five years the plan covers. From November the new year counts as year one, because that is what you are planning. */
export function planYears(): number[] {
  const now = new Date()
  const first = now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0)
  return [0, 1, 2, 3, 4].map((n) => first + n)
}

/** The 5-year plan of a client or campus, one column per year. */
export default function ClientPlan({ clientId, items, campuses, view, onChange }: {
  clientId: string; items: PlanItem[]; campuses: Campus[]; view: CampusView; onChange: () => void
}) {
  const [editing, setEditing] = useState<PlanItem | number | null>(null) // a line to change, or the year to add one to
  const campusName = (id: string | null) => campuses.find((c) => c.id === id)?.name
  // Older or later years only show when something is planned in them
  const years = [...new Set([...planYears(), ...items.map((i) => i.year)])].sort((a, b) => a - b)
  return (
    <section>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">5-year plan</h2>
        <button className="btn-ghost" onClick={() => setEditing(editing === null ? planYears()[0] : null)}>{editing === null ? 'Add to the plan' : 'Close'}</button>
      </div>
      {editing !== null && (
        <PlanForm key={typeof editing === 'number' ? `new-${editing}` : editing.id} item={typeof editing === 'number' ? null : editing} year={typeof editing === 'number' ? editing : editing.year}
          years={years} clientId={clientId} campuses={campuses} view={view} onDone={() => { setEditing(null); onChange() }} />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {years.map((year) => {
          const list = items.filter((i) => i.year === year)
          const cost = list.reduce((sum, i) => sum + Number(i.est_cost ?? 0), 0)
          return (
            <div key={year} className="flex flex-col gap-2 rounded-xl bg-raised p-3">
              <p className="flex items-baseline justify-between gap-2 px-1"><b className="text-base tabular-nums">{year}</b>{cost > 0 && <span className="text-xs text-muted tabular-nums">about {rand(cost)}</span>}</p>
              {list.map((i) => (
                <button key={i.id} onClick={() => setEditing(i)} className="cursor-pointer rounded-xl border border-line bg-panel p-3 text-left text-sm hover:border-line-2">
                  <span className="font-medium">{i.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{[i.area, view === null && campusName(i.campus_id)].filter(Boolean).join(', ')}</span>
                  <span className={`pill mt-2 ${STATUS[i.status].tone}`}>{STATUS[i.status].label}</span>
                </button>
              ))}
              <button className="min-h-9 cursor-pointer rounded-lg px-1 text-left text-sm text-muted hover:text-accent-text" onClick={() => setEditing(year)} aria-label={`Add to ${year}`}>Add</button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function PlanForm({ item, year, years, clientId, campuses, view, onDone }: {
  item: PlanItem | null; year: number; years: number[]; clientId: string; campuses: Campus[]; view: CampusView; onDone: () => void
}) {
  const [f, setF] = useState({
    year: String(year), area: item?.area ?? 'Network', title: item?.title ?? '', status: item?.status ?? 'planned',
    est_cost: item?.est_cost ? String(item.est_cost) : '', notes: item?.notes ?? '',
    campus_id: item ? item.campus_id ?? '' : view && view !== NOT_LINKED ? view : '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const row = {
      client_id: clientId, campus_id: f.campus_id || null, year: Number(f.year), area: f.area, title: f.title.trim(),
      status: f.status, est_cost: f.est_cost ? Number(f.est_cost) : null, notes: f.notes.trim() || null,
    }
    const { error } = item ? await supabase.from('client_plans').update(row).eq('id', item.id) : await supabase.from('client_plans').insert(row)
    setBusy(false)
    if (error) setError(error.message)
    else onDone()
  }
  async function remove() {
    if (!item || !window.confirm(`Take "${item.title}" off the plan?`)) return
    const { error } = await supabase.from('client_plans').delete().eq('id', item.id)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <form onSubmit={submit} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-line p-4">
      <label className="label w-28">Year
        <select className="input" value={f.year} onChange={(e) => set('year', e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
      </label>
      <label className="label flex-[3_1_260px]">What should happen
        <input className="input" required value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Replace the access points" />
      </label>
      <label className="label flex-[1_1_160px]">Area
        <select className="input" value={f.area} onChange={(e) => set('area', e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      {campuses.length > 0 && (
        <label className="label flex-[1_1_170px]">Campus
          <select className="input" value={f.campus_id} onChange={(e) => set('campus_id', e.target.value)}>
            <option value="">No campus</option>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="label flex-[1_1_140px]">Rough cost (R)
        <input className="input" type="number" min="0" step="any" value={f.est_cost} onChange={(e) => set('est_cost', e.target.value)} />
      </label>
      <label className="label flex-[1_1_120px]">Status
        <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
      </label>
      <label className="label basis-full">Notes
        <textarea className="input min-h-16 py-2" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </label>
      <button className="btn-primary" disabled={busy}>{item ? 'Save changes' : 'Add'}</button>
      {item && <button type="button" className="btn-ghost text-danger" onClick={remove}>Delete</button>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  )
}
