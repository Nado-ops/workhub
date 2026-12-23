import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { todayISO } from '../lib/format'
import { friendlyError } from '../lib/projects'
import { STATUS_LABEL, type ItemStatus, type ProjectItem } from './ProjectChecklist'

const CHOICES: ItemStatus[] = ['done', 'doing', 'waiting', 'todo']

/**
 * The quick way to keep a project up to date: write what you did, one thing per line, and/or
 * tick off open items you finished. Everything lands in the checklist (and "Work done") in one save.
 */
export default function LogWork({ projectId, items, hasClient, onSaved, onClose }: {
  projectId: string
  items: ProjectItem[]
  hasClient: boolean // only then does "show to the client" mean anything
  onSaved: (status: ItemStatus) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [status, setStatus] = useState<ItemStatus>('done')
  const [day, setDay] = useState(todayISO())
  const [area, setArea] = useState('')
  const [waitingOn, setWaitingOn] = useState('')
  const [notes, setNotes] = useState('')
  const [show, setShow] = useState(true)
  const [finished, setFinished] = useState<string[]>([]) // ids of open items ticked off
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const areas = [...new Set(items.map((i) => i.area).filter((a): a is string => !!a))]
  const open = items.filter((i) => i.status !== 'done')
  const isDone = status === 'done'
  const shared = hasClient && show
  const total = lines.length + (isDone ? finished.length : 0)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (lines.some((l) => l.length > 200)) return setError('Keep each line under 200 letters. Put the detail in the note.')
    setBusy(true)
    setError(null)

    if (lines.length > 0) {
      const start = Math.max(0, ...items.map((i) => i.position)) + 1
      const { error } = await supabase.from('project_items').insert(lines.map((title, n) => ({
        project_id: projectId, position: start + n, title, status,
        area: area.trim() || null,
        notes: notes.trim() || null,
        done_on: isDone ? day : null,
        waiting_on: status === 'waiting' ? waitingOn.trim() || null : null,
        client_visible: isDone && shared, // open work stays with the team
      })))
      if (error) { setBusy(false); return setError(friendlyError(error)) }
      setText('') // saved: if the next step fails, trying again won't add these twice
    }

    if (isDone && finished.length > 0) {
      const { error } = await supabase.from('project_items')
        .update({ status: 'done', done_on: day, waiting_on: null, ...(shared ? { client_visible: true } : {}) })
        .in('id', finished)
      if (error) { setBusy(false); return setError(friendlyError(error)) }
    }
    setBusy(false)
    onSaved(status)
  }

  return (
    <form onSubmit={save} aria-label="Add work" className="card flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Add work</h2>
        <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
      </div>

      <label className="label">What did you do? One thing per line
        <textarea autoFocus className="input min-h-24 py-2" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'Confirmed the Resend account\nAdded tele.org.za in Resend'} />
      </label>

      <div className="flex flex-wrap items-end gap-3">
        <label className="label flex-[1_1_140px]">Status
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as ItemStatus)}>
            {CHOICES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        {isDone && (
          <label className="label flex-[1_1_150px]">Done on
            <input className="input" type="date" required max={todayISO()} value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
        )}
        {status === 'waiting' && (
          <label className="label flex-[1_1_170px]">Waiting on
            <input className="input" maxLength={80} value={waitingOn} onChange={(e) => setWaitingOn(e.target.value)} placeholder="Finance, Mel, Microsoft" />
          </label>
        )}
        <label className="label flex-[2_1_200px]">Area (optional)
          <input className="input" list="log-areas" maxLength={60} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Pick one or type a new one" />
          <datalist id="log-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
        </label>
      </div>

      <label className="label">Note (optional)
        <textarea className="input min-h-12 py-2" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {isDone && open.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm text-soft">Finished something already on the checklist? Tick it off here too</legend>
          <div className="max-h-52 overflow-y-auto rounded-xl border border-line">
            {open.map((i) => (
              <label key={i.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line px-3 py-2 text-sm last:border-b-0 hover:bg-hover">
                <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={finished.includes(i.id)}
                  onChange={(e) => setFinished((cur) => (e.target.checked ? [...cur, i.id] : cur.filter((x) => x !== i.id)))} />
                <span className="min-w-0 flex-1">{i.title}</span>
                {i.status !== 'todo' && <span className="shrink-0 text-xs text-muted">{STATUS_LABEL[i.status]}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {isDone && hasClient && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="size-4 accent-accent" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show this to the client, with its note
        </label>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary self-start" disabled={busy || total === 0}>
        {busy ? 'Saving…' : total > 1 ? `Save ${total} items` : 'Save'}
      </button>
    </form>
  )
}
