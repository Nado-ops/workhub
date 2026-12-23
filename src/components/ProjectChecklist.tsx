import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { shortDate, todayISO } from '../lib/format'
import { personName, useTeam } from '../lib/team'
import { friendlyError } from '../lib/projects'
import Tabs from './Tabs'

// Project checklist (migration 035): what has been done and what is still to do.
// The project's progress % is worked out from this list by the database.

export type ItemStatus = 'todo' | 'doing' | 'waiting' | 'done'

export interface ProjectItem {
  id: string
  project_id: string
  position: number
  area: string | null
  title: string
  status: ItemStatus
  owner_id: string | null
  due_date: string | null
  done_on: string | null
  waiting_on: string | null // who or what is holding it up
  link: string | null
  notes: string | null
  client_visible: boolean
}

export const STATUS_LABEL: Record<ItemStatus, string> = {
  todo: 'To do',
  doing: 'In progress',
  waiting: 'Waiting',
  done: 'Done',
}

const STATUS_TONE: Record<ItemStatus, string> = {
  todo: 'bg-raised text-soft',
  doing: 'bg-info-soft text-info',
  waiting: 'bg-warn-soft text-warn',
  done: 'bg-success-soft text-success',
}

const STATUSES: ItemStatus[] = ['todo', 'doing', 'waiting', 'done']

type Filter = 'open' | ItemStatus | 'all'

export default function ProjectChecklist({ projectId, onChange }: { projectId: string; onChange?: () => void }) {
  const team = useTeam()
  const [items, setItems] = useState<ProjectItem[]>([])
  const [filter, setFilter] = useState<Filter>('open')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase
      .from('project_items')
      .select('*')
      .eq('project_id', projectId)
      .order('position')
      .order('created_at')
    if (error) setError(friendlyError(error))
    setItems((data as ProjectItem[] | null) ?? [])
  }
  useEffect(() => { load() }, [projectId])

  async function changed() {
    await load()
    onChange?.() // the project's progress % has been recalculated
  }

  async function setStatus(item: ProjectItem, status: ItemStatus) {
    const { error } = await supabase.from('project_items').update({ status }).eq('id', item.id)
    if (error) { setError(error.message); return }
    changed()
  }

  async function remove(item: ProjectItem) {
    if (!window.confirm(`Remove "${item.title}" from the checklist?`)) return
    const { error } = await supabase.from('project_items').delete().eq('id', item.id)
    if (error) { setError(error.message); return }
    changed()
  }

  const counts = useMemo(() => {
    const c = { todo: 0, doing: 0, waiting: 0, done: 0 }
    for (const i of items) c[i.status] += 1
    return c
  }, [items])
  const open = items.length - counts.done
  const pct = items.length ? Math.round((100 * counts.done) / items.length) : 0

  const shown = items.filter((i) =>
    filter === 'all' ? true : filter === 'open' ? i.status !== 'done' : i.status === filter,
  )

  // Group by area, keeping the order areas first appear in
  const groups = useMemo(() => {
    const map = new Map<string, ProjectItem[]>()
    for (const i of shown) {
      const key = i.area?.trim() || 'General'
      map.set(key, [...(map.get(key) ?? []), i])
    }
    return [...map.entries()]
  }, [shown])

  const areas = useMemo(() => [...new Set(items.map((i) => i.area).filter(Boolean) as string[])], [items])

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="flex flex-wrap items-center gap-4 border-b border-line p-4">
        <div className="min-w-0 flex-[1_1_220px]">
          <p className="text-sm font-semibold">
            {items.length === 0 ? 'No checklist yet' : `${counts.done} of ${items.length} done · ${open} still to do`}
          </p>
          <div className="mt-2 h-2 rounded bg-raised" aria-hidden="true">
            <div className="h-2 rounded bg-accent" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {STATUSES.map((s) => (
            <span key={s} className={`pill ${STATUS_TONE[s]}`}>{STATUS_LABEL[s]} {counts[s]}</span>
          ))}
        </div>
      </div>

      <Tabs
        value={filter}
        onChange={setFilter}
        tabs={[
          { key: 'open', label: 'Still to do', count: open },
          { key: 'waiting', label: 'Waiting', count: counts.waiting },
          { key: 'done', label: 'Done', count: counts.done },
          { key: 'all', label: 'All', count: items.length },
        ]}
      />

      {error && <p className="px-4 pt-3 text-sm text-danger">{error}</p>}

      {shown.length === 0 && (
        <p className="p-4 text-sm text-muted">
          {items.length === 0 ? 'Add the first item below.' : 'Nothing in this list.'}
        </p>
      )}

      {groups.map(([area, list]) => (
        <div key={area} className="border-t border-line first:border-t-0">
          <p className="bg-well px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{area}</p>
          <ul>
            {list.map((item) =>
              editing === item.id ? (
                <li key={item.id} className="border-t border-line p-4">
                  <ItemForm
                    projectId={projectId}
                    item={item}
                    areas={areas}
                    team={team}
                    onDone={() => { setEditing(null); changed() }}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li key={item.id} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-accent"
                    checked={item.status === 'done'}
                    aria-label={`Mark "${item.title}" as ${item.status === 'done' ? 'not done' : 'done'}`}
                    onChange={() => setStatus(item, item.status === 'done' ? 'todo' : 'done')}
                  />
                  <div className="min-w-0 flex-[1_1_220px]">
                    <p className={`text-sm font-medium ${item.status === 'done' ? 'text-muted line-through' : ''}`}>
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {[
                        item.status === 'waiting' && item.waiting_on ? `Waiting on ${item.waiting_on}` : null,
                        item.owner_id ? personName(team.find((t) => t.id === item.owner_id)) : null,
                        item.status === 'done' && item.done_on ? `Done ${shortDate(item.done_on)}` : null,
                        item.status !== 'done' && item.due_date
                          ? `${item.due_date < todayISO() ? 'Overdue · ' : ''}Due ${shortDate(item.due_date)}`
                          : null,
                        item.client_visible ? 'Client can see' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {item.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-soft">{item.notes}</p>}
                  </div>
                  {item.link && (
                    <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-xs text-accent-text hover:underline">
                      Open link
                    </a>
                  )}
                  <select
                    className={`pill cursor-pointer border-0 ${STATUS_TONE[item.status]}`}
                    value={item.status}
                    aria-label={`Status of "${item.title}"`}
                    onChange={(e) => setStatus(item, e.target.value as ItemStatus)}
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                  <button className="btn-ghost h-8 px-2 text-xs" onClick={() => setEditing(item.id)}>Edit</button>
                  <button className="btn-ghost h-8 px-2 text-xs text-danger" onClick={() => remove(item)}>Remove</button>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}

      <div className="border-t border-line p-4">
        <ItemForm
          projectId={projectId}
          item={null}
          areas={areas}
          team={team}
          nextPosition={Math.max(0, ...items.map((i) => i.position)) + 1}
          onDone={changed}
        />
      </div>
    </div>
  )
}

/** Add a new item, or edit one. */
function ItemForm({
  projectId, item, areas, team, nextPosition = 0, onDone, onCancel,
}: {
  projectId: string
  item: ProjectItem | null
  areas: string[]
  team: ReturnType<typeof useTeam>
  nextPosition?: number
  onDone: () => void
  onCancel?: () => void
}) {
  const [f, setF] = useState({
    area: item?.area ?? '',
    title: item?.title ?? '',
    status: item?.status ?? ('todo' as ItemStatus),
    owner_id: item?.owner_id ?? '',
    due_date: item?.due_date ?? '',
    waiting_on: item?.waiting_on ?? '',
    link: item?.link ?? '',
    notes: item?.notes ?? '',
    client_visible: item?.client_visible ?? false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string | boolean) => setF((cur) => ({ ...cur, [k]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const link = f.link.trim()
    if (link && !/^https?:\/\//i.test(link)) { setError('Links must start with http:// or https://'); return }
    setBusy(true)
    const row = {
      area: f.area.trim() || null,
      title: f.title.trim(),
      status: f.status,
      owner_id: f.owner_id || null,
      due_date: f.due_date || null,
      waiting_on: f.status === 'waiting' ? f.waiting_on.trim() || null : null,
      link: link || null,
      notes: f.notes.trim() || null,
      client_visible: f.client_visible,
    }
    const { error } = item
      ? await supabase.from('project_items').update(row).eq('id', item.id)
      : await supabase.from('project_items').insert({ ...row, project_id: projectId, position: nextPosition })
    setBusy(false)
    if (error) { setError(error.message); return }
    if (!item) setF((cur) => ({ ...cur, title: '', due_date: '', waiting_on: '', link: '', notes: '', status: 'todo' }))
    setError(null)
    onDone()
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className="label flex-[1_1_140px]">Area
        <input className="input" list={`areas-${projectId}`} value={f.area} onChange={(e) => set('area', e.target.value)} placeholder="Payments" maxLength={60} />
        <datalist id={`areas-${projectId}`}>{areas.map((a) => <option key={a} value={a} />)}</datalist>
      </label>
      <label className="label flex-[3_1_240px]">{item ? 'Item' : 'New item'}
        <input className="input" required maxLength={200} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Add Paystack keys in Cloudflare" />
      </label>
      <label className="label flex-[1_1_130px]">Status
        <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      </label>
      <label className="label flex-[1_1_150px]">Who
        <select className="input" value={f.owner_id} onChange={(e) => set('owner_id', e.target.value)}>
          <option value="">Nobody yet</option>
          {team.map((t) => <option key={t.id} value={t.id}>{personName(t)}</option>)}
        </select>
      </label>
      <label className="label flex-[1_1_140px]">Due
        <input className="input" type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} />
      </label>
      {f.status === 'waiting' && (
        <label className="label flex-[1_1_180px]">Waiting on
          <input className="input" maxLength={80} value={f.waiting_on} onChange={(e) => set('waiting_on', e.target.value)} placeholder="Finance, Mel, Microsoft…" />
        </label>
      )}
      {item && (
        <>
          <label className="label flex-[2_1_240px]">Link (optional)
            <input className="input" type="url" value={f.link} onChange={(e) => set('link', e.target.value)} placeholder="https://github.com/…/pull/43" />
          </label>
          <label className="label flex-[3_1_280px]">Notes (optional)
            <input className="input" maxLength={2000} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          </label>
          <label className="flex basis-full items-center gap-2.5 text-sm text-soft">
            <input type="checkbox" className="h-4 w-4 accent-accent" checked={f.client_visible} onChange={(e) => set('client_visible', e.target.checked)} />
            Show this item to the client in their portal
          </label>
        </>
      )}
      <button className={item ? 'btn-primary' : 'btn-ghost'} disabled={busy}>{item ? 'Save' : '+ Add'}</button>
      {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
      {error && <p className="basis-full text-sm text-danger">{error}</p>}
    </form>
  )
}
