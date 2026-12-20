import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { formatDuration, shortDate, todayISO } from '../lib/format'
import Tabs from './Tabs'
import { ArrowDown, ArrowUp } from 'lucide-react'

// Workflow steps and training records for one project (migration 016).
// The team adds and edits them; the client reads them in their portal and confirms training.

interface Step { id: string; position: number; title: string; details: string | null; owner: string | null }
interface Training {
  id: string; topic: string; trained_on: string; minutes: number | null; attendees: string | null; notes: string | null
  confirmed_at: string | null; trainer: { full_name: string } | null
}

export default function ProjectWorkflow({ projectId, editable }: { projectId: string; editable: boolean }) {
  const [tab, setTab] = useState<'workflow' | 'training'>('workflow')
  const [steps, setSteps] = useState<Step[]>([])
  const [training, setTraining] = useState<Training[]>([])
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const [s, t] = await Promise.all([
      supabase.from('workflow_steps').select('id, position, title, details, owner').eq('project_id', projectId).order('position'),
      supabase.from('training_sessions').select('id, topic, trained_on, minutes, attendees, notes, confirmed_at, trainer:profiles!training_sessions_trainer_id_fkey(full_name)')
        .eq('project_id', projectId).order('trained_on', { ascending: false }),
    ])
    if (s.error || t.error) setError((s.error ?? t.error)!.message)
    setSteps((s.data as Step[] | null) ?? [])
    setTraining((t.data as Training[] | null) ?? [])
  }
  useEffect(() => { load() }, [projectId])

  const unconfirmed = training.filter((t) => !t.confirmed_at).length

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'workflow', label: 'Workflow', count: steps.length },
        { key: 'training', label: 'Training', count: training.length },
      ]} />
      <div className="p-4">
        {error && <p className="mb-2 text-sm text-danger">{error}</p>}
        {tab === 'workflow'
          ? <WorkflowSteps projectId={projectId} steps={steps} editable={editable} onChange={load} />
          : <TrainingLog projectId={projectId} rows={training} editable={editable} onChange={load} />}
        {!editable && tab === 'workflow' && unconfirmed > 0 && (
          <p className="mt-3 text-xs text-warn">{unconfirmed} training session{unconfirmed === 1 ? '' : 's'} waiting for you to confirm. See the Training tab.</p>
        )}
      </div>
    </div>
  )
}

/** "How it's done": numbered steps the client's people can follow after we leave. */
function WorkflowSteps({ projectId, steps, editable, onChange }: { projectId: string; steps: Step[]; editable: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState<Step | 'new' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function move(i: number, dir: -1 | 1) {
    const a = steps[i], b = steps[i + dir]
    if (!a || !b) return
    // Swap the two positions (use the list index so gaps or duplicates sort themselves out)
    const r = await Promise.all([
      supabase.from('workflow_steps').update({ position: i + dir }).eq('id', a.id),
      supabase.from('workflow_steps').update({ position: i }).eq('id', b.id),
    ])
    const err = r.find((x) => x.error)?.error
    if (err) setMsg(err.message)
    onChange()
  }
  async function remove(s: Step) {
    if (!confirm(`Delete the step “${s.title}”?`)) return
    const { error } = await supabase.from('workflow_steps').delete().eq('id', s.id)
    if (error) setMsg(error.message)
    onChange()
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        {editable ? 'Write down how the work is done, step by step, so the client’s team can carry on without us.' : 'How the work is done, step by step.'}
      </p>
      {steps.length === 0 && <p className="text-sm text-muted">No steps written yet.</p>}
      <ol className="flex flex-col gap-2">
        {steps.map((s, i) => editing !== 'new' && editing?.id === s.id ? (
          <li key={s.id}><StepForm projectId={projectId} step={s} position={s.position} onDone={() => { setEditing(null); onChange() }} /></li>
        ) : (
          <li key={s.id} className="flex gap-3 rounded-lg bg-raised p-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-ink">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.title}{s.owner && <span className="ml-2 text-xs font-normal text-muted">· {s.owner}</span>}</p>
              {s.details && <p className="mt-0.5 whitespace-pre-wrap text-sm text-soft">{s.details}</p>}
            </div>
            {editable && (
              <div className="flex shrink-0 items-start gap-1">
                <button className="btn-ghost h-8 px-2" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} strokeWidth={1.75} aria-hidden="true" /></button>
                <button className="btn-ghost h-8 px-2" aria-label="Move down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} strokeWidth={1.75} aria-hidden="true" /></button>
                <button className="btn-ghost h-8 px-2 text-xs" onClick={() => setEditing(s)}>Edit</button>
                <button className="btn-ghost h-8 px-2 text-xs text-danger" onClick={() => remove(s)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {editable && (editing === 'new'
        ? <StepForm projectId={projectId} step={null} position={steps.length} onDone={() => { setEditing(null); onChange() }} />
        : <button className="btn-ghost self-start" onClick={() => setEditing('new')}>+ Add a step</button>)}
      {msg && <p className="text-sm text-danger">{msg}</p>}
    </div>
  )
}

function StepForm({ projectId, step, position, onDone }: { projectId: string; step: Step | null; position: number; onDone: () => void }) {
  const [title, setTitle] = useState(step?.title ?? '')
  const [owner, setOwner] = useState(step?.owner ?? '')
  const [details, setDetails] = useState(step?.details ?? '')
  const [msg, setMsg] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const row = { title: title.trim(), owner: owner.trim() || null, details: details.trim() || null }
    const { error } = step
      ? await supabase.from('workflow_steps').update(row).eq('id', step.id)
      : await supabase.from('workflow_steps').insert({ ...row, project_id: projectId, position })
    if (error) { setMsg(error.message); return }
    onDone()
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
      <label className="label flex-[2_1_220px]">Step
        <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enrol a new learner" />
      </label>
      <label className="label flex-[1_1_160px]">Who does it
        <input className="input" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Reception" />
      </label>
      <label className="label basis-full">How it’s done
        <textarea className="input min-h-20 py-2" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Open Learners → Add learner, fill in the ID number, then click Save." />
      </label>
      <button className="btn-primary h-10">{step ? 'Save step' : 'Add step'}</button>
      <button type="button" className="btn-ghost h-10" onClick={onDone}>Cancel</button>
      {msg && <span className="text-sm text-danger">{msg}</span>}
    </form>
  )
}

/** Who was trained, on what and when. The client confirms each session so there's a record both sides agree on. */
function TrainingLog({ projectId, rows, editable, onChange }: { projectId: string; rows: Training[]; editable: boolean; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ topic: '', trained_on: todayISO(), minutes: '', attendees: '', notes: '' })
  const [msg, setMsg] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }))

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('training_sessions').insert({
      project_id: projectId, topic: f.topic.trim(), trained_on: f.trained_on,
      minutes: Number(f.minutes) || null, attendees: f.attendees.trim() || null, notes: f.notes.trim() || null,
    })
    if (error) { setMsg(error.message); return }
    setF({ topic: '', trained_on: todayISO(), minutes: '', attendees: '', notes: '' })
    setAdding(false)
    onChange()
  }
  async function confirmIt(id: string) {
    const { error } = await supabase.rpc('confirm_training', { p_id: id })
    if (error) setMsg(error.message)
    onChange()
  }
  async function remove(t: Training) {
    if (!confirm(`Delete the training “${t.topic}”?`)) return
    const { error } = await supabase.from('training_sessions').delete().eq('id', t.id)
    if (error) setMsg(error.message)
    onChange()
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        {editable ? 'Log every training session. The client confirms it in their portal, so there’s a record that it happened.' : 'Training our team gave your people. Please confirm each session you received.'}
      </p>
      {rows.length === 0 && <p className="text-sm text-muted">No training logged yet.</p>}
      {rows.map((t) => (
        <div key={t.id} className="flex flex-wrap items-start gap-3 rounded-lg bg-raised p-3">
          <div className="min-w-0 flex-[1_1_240px]">
            <p className="font-medium">{t.topic}</p>
            <p className="text-xs text-muted">
              {shortDate(t.trained_on)}{t.minutes ? ` · ${formatDuration(t.minutes)}` : ''}{t.trainer ? ` · by ${t.trainer.full_name}` : ''}
            </p>
            {t.attendees && <p className="mt-1 text-sm text-soft">Trained: {t.attendees}</p>}
            {t.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-soft">{t.notes}</p>}
          </div>
          {t.confirmed_at
            ? <span className="pill bg-success-soft text-success">Confirmed {shortDate(t.confirmed_at)}</span>
            : editable
              ? <span className="pill bg-warn-soft text-warn">Waiting for client</span>
              : <button className="btn-primary h-9" onClick={() => confirmIt(t.id)}>Yes, we received this</button>}
          {editable && <button className="btn-ghost h-8 px-2 text-xs text-danger" onClick={() => remove(t)}>Delete</button>}
        </div>
      ))}
      {editable && (adding ? (
        <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
          <label className="label flex-[2_1_220px]">What was covered
            <input className="input" required value={f.topic} onChange={(e) => set('topic', e.target.value)} placeholder="How to enrol learners" />
          </label>
          <label className="label flex-[1_1_150px]">Date
            <input className="input" type="date" required value={f.trained_on} onChange={(e) => set('trained_on', e.target.value)} />
          </label>
          <label className="label flex-[1_1_110px]">Minutes
            <input className="input" inputMode="numeric" value={f.minutes} onChange={(e) => set('minutes', e.target.value)} />
          </label>
          <label className="label basis-full">Who was trained
            <input className="input" value={f.attendees} onChange={(e) => set('attendees', e.target.value)} placeholder="Jane (reception), Tom (admin)" />
          </label>
          <label className="label basis-full">Notes
            <textarea className="input min-h-16 py-2" value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Handed over the step-by-step guide. Follow-up session next week." />
          </label>
          <button className="btn-primary h-10">Log training</button>
          <button type="button" className="btn-ghost h-10" onClick={() => setAdding(false)}>Cancel</button>
        </form>
      ) : <button className="btn-ghost self-start" onClick={() => setAdding(true)}>+ Log training</button>)}
      {msg && <p className="text-sm text-danger">{msg}</p>}
    </div>
  )
}
