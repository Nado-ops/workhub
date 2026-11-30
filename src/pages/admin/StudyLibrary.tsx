import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { todayISO } from '../../lib/format'
import StudyFiles from '../../components/StudyFiles'
import { IQ_CERTIFICATE, IQ_DONE_TOPICS, IQ_DONE_UNITS, IQ_PROGRAMME } from '../../lib/studyTemplate'

// Study library: course → unit → topic. Each topic has your notes and files.
// Owner only (migration 022): nobody else can see any of this.

interface Course { id: string; name: string; programme: string | null; due_on: string | null; sort: number }
interface Unit { id: string; course_id: string; name: string; opens_on: string | null; sort: number }
interface Topic { id: string; unit_id: string; title: string; notes: string | null; done: boolean; sort: number }

const niceDate = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })

export default function StudyLibrary() {
  const { profile } = useAuth()
  const [courses, setCourses] = useState<Course[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [courseId, setCourseId] = useState<string | null>(null)
  const [openTopic, setOpenTopic] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newCourse, setNewCourse] = useState('')
  const [newUnit, setNewUnit] = useState('')

  async function load() {
    const [c, u, t] = await Promise.all([
      supabase.from('study_courses').select('*').order('sort'),
      supabase.from('study_units').select('*').order('sort'),
      supabase.from('study_topics').select('*').order('sort'),
    ])
    const err = c.error ?? u.error ?? t.error
    if (err) setError(err.message.includes('study_courses') ? 'The Study library tables are missing: run migration 022 in Supabase first.' : err.message)
    const cs = (c.data as Course[] | null) ?? []
    setCourses(cs)
    setUnits((u.data as Unit[] | null) ?? [])
    setTopics((t.data as Topic[] | null) ?? [])
    setCourseId((cur) => (cur && cs.some((x) => x.id === cur) ? cur : cs[0]?.id ?? null))
    setLoaded(true)
  }
  useEffect(() => { load() }, [])

  /** Create the IQ Academy certificate outline in one go (only offered when the library is empty). */
  async function loadTemplate() {
    setBusy(true)
    setError(null)
    try {
      for (const [ci, c] of IQ_CERTIFICATE.entries()) {
        const { data: course, error: ce } = await supabase.from('study_courses')
          .insert({ name: c.name, programme: IQ_PROGRAMME, due_on: c.due ?? null, sort: ci }).select('id').single()
        if (ce || !course) throw new Error(ce?.message ?? 'Could not add a course.')
        for (const [ui, u] of c.units.entries()) {
          const { data: unit, error: ue } = await supabase.from('study_units')
            .insert({ course_id: course.id, name: u.name, opens_on: u.opens ?? null, sort: ui }).select('id').single()
          if (ue || !unit) throw new Error(ue?.message ?? 'Could not add a unit.')
          const unitDone = IQ_DONE_UNITS.has(`${c.name}|${u.name}`)
          const rows = u.topics.map((title, ti) => ({
            unit_id: unit.id, title, sort: ti, done: unitDone || IQ_DONE_TOPICS.has(`${c.name}|${title}`),
          }))
          if (rows.length) {
            const { error: te } = await supabase.from('study_topics').insert(rows)
            if (te) throw new Error(te.message)
          }
        }
      }
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
    load()
  }

  async function addCourse(e: FormEvent) {
    e.preventDefault()
    if (!newCourse.trim()) return
    const { data, error } = await supabase.from('study_courses')
      .insert({ name: newCourse.trim(), sort: courses.length }).select('id').single()
    if (error) { setError(error.message); return }
    setNewCourse('')
    setCourseId(data.id)
    load()
  }

  async function addUnit(e: FormEvent) {
    e.preventDefault()
    if (!newUnit.trim() || !courseId) return
    const count = units.filter((u) => u.course_id === courseId).length
    const { error } = await supabase.from('study_units').insert({ course_id: courseId, name: newUnit.trim(), sort: count })
    if (error) { setError(error.message); return }
    setNewUnit('')
    load()
  }

  async function addTopic(unitId: string, title: string) {
    const count = topics.filter((t) => t.unit_id === unitId).length
    const { data, error } = await supabase.from('study_topics').insert({ unit_id: unitId, title, sort: count }).select('id').single()
    if (error) { setError(error.message); return }
    setOpenTopic(data.id)
    load()
  }

  async function toggleTopic(t: Topic) {
    // Update the screen straight away, then save
    setTopics((all) => all.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)))
    const { error } = await supabase.from('study_topics').update({ done: !t.done }).eq('id', t.id)
    if (error) { setError(error.message); load() }
  }

  async function rename(table: 'study_courses' | 'study_units' | 'study_topics', id: string, current: string) {
    const name = prompt('New name', current)?.trim()
    if (!name || name === current) return
    const field = table === 'study_topics' ? 'title' : 'name'
    const { error } = await supabase.from(table).update({ [field]: name }).eq('id', id)
    if (error) setError(error.message)
    load()
  }

  async function remove(table: 'study_courses' | 'study_units' | 'study_topics', id: string, label: string) {
    // Deleting a course or unit also deletes what is inside it (on delete cascade).
    // Files stay in storage under the topic's folder; delete those first if you want them gone.
    if (!confirm(`Delete "${label}" and everything inside it? This can't be undone.`)) return
    const { error } = await supabase.from(table).delete().eq('id', id)
    if (error) setError(error.message)
    load()
  }

  const course = courses.find((c) => c.id === courseId) ?? null
  const courseUnits = units.filter((u) => u.course_id === courseId)
  const progress = (unitIds: string[]) => {
    const ts = topics.filter((t) => unitIds.includes(t.unit_id))
    return { done: ts.filter((t) => t.done).length, total: ts.length }
  }
  const today = todayISO()

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Study library</h1>
          <p className="mt-1 text-sm text-muted">Your courses, notes and files in one place. Only you can see this page. <Link to="/app/study" className="font-medium text-accent-text">Study reminders</Link></p>
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      {loaded && courses.length === 0 && (
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-semibold">Start your library</h2>
          <p className="text-sm text-soft">Load your {IQ_PROGRAMME} with every course and unit already set up, and what you have finished already ticked. Or add your own course below.</p>
          <div><button className="btn-primary h-11" disabled={busy} onClick={loadTemplate}>{busy ? 'Setting up…' : 'Load my business management certificate'}</button></div>
        </section>
      )}

      <div className="flex flex-wrap items-start gap-4">
        {/* Courses */}
        <aside className="card flex min-w-0 flex-[1_1_240px] flex-col gap-1 p-3">
          <p className="px-2 pt-1 text-[11px] tracking-widest text-muted">COURSES</p>
          {courses.map((c) => {
            const p = progress(units.filter((u) => u.course_id === c.id).map((u) => u.id))
            const active = c.id === courseId
            return (
              <button key={c.id} onClick={() => { setCourseId(c.id); setOpenTopic(null) }}
                className={`flex cursor-pointer flex-col gap-1.5 rounded-lg px-3 py-2.5 text-left ${active ? 'bg-hover' : 'hover:bg-hover'}`}>
                <span className={`text-sm ${active ? 'font-semibold' : 'text-soft'}`}>{c.name}</span>
                {p.total > 0
                  ? <span className="flex items-center gap-2"><span className="h-1.5 flex-1 rounded bg-raised"><span className="block h-1.5 rounded bg-accent" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} /></span><span className="text-[11px] text-muted">{p.done}/{p.total}</span></span>
                  : <span className="text-[11px] text-muted">No topics yet</span>}
              </button>
            )
          })}
          <form onSubmit={addCourse} className="mt-2 flex gap-2 border-t border-line px-1 pt-3">
            <input className="input min-w-0 flex-1" value={newCourse} onChange={(e) => setNewCourse(e.target.value)} placeholder="New course" aria-label="New course name" />
            <button className="btn-ghost h-11 px-3">Add</button>
          </form>
        </aside>

        {/* Units and topics of the chosen course */}
        <div className="flex min-w-0 flex-[3_1_480px] flex-col gap-4">
          {course && (
            <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">{course.name}</h2>
                <p className="text-sm text-muted">
                  {course.programme ?? 'Course'}
                  {course.due_on && <> · <span className="font-medium text-accent-text">Due {niceDate(course.due_on)}</span></>}
                </p>
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost h-9 px-3 text-xs" onClick={() => rename('study_courses', course.id, course.name)}>Rename</button>
                <button className="btn-ghost h-9 px-3 text-xs text-danger" onClick={() => remove('study_courses', course.id, course.name)}>Delete</button>
              </div>
            </section>
          )}

          {course && courseUnits.length === 0 && <p className="text-sm text-muted">No units yet. This course may still be locked; add units when it opens.</p>}

          {courseUnits.map((u) => {
            const unitTopics = topics.filter((t) => t.unit_id === u.id)
            const p = progress([u.id])
            const locked = !!u.opens_on && u.opens_on > today
            return (
              <section key={u.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{u.name}</h3>
                    <p className="text-xs text-muted">
                      {p.total ? `${p.done} of ${p.total} topics done` : 'No topics yet'}
                      {u.opens_on && <> · <span className={locked ? 'text-warn' : ''}>{locked ? 'Opens' : 'Opened'} {niceDate(u.opens_on)}</span></>}
                    </p>
                  </div>
                  <div className="flex gap-3 text-xs">
                    <button className="cursor-pointer text-muted hover:text-text" onClick={() => rename('study_units', u.id, u.name)}>Rename</button>
                    <button className="cursor-pointer text-muted hover:text-danger" onClick={() => remove('study_units', u.id, u.name)}>Delete</button>
                  </div>
                </div>

                <div className="mt-3" />
                {unitTopics.map((t) => (
                  <TopicRow key={t.id} topic={t} open={openTopic === t.id} userId={profile?.id}
                    onToggleOpen={() => setOpenTopic(openTopic === t.id ? null : t.id)}
                    onToggleDone={() => toggleTopic(t)}
                    onRename={() => rename('study_topics', t.id, t.title)}
                    onDelete={() => remove('study_topics', t.id, t.title)}
                    onSaved={(notes) => setTopics((all) => all.map((x) => (x.id === t.id ? { ...x, notes } : x)))}
                    onError={setError} />
                ))}
                <AddTopic onAdd={(title) => addTopic(u.id, title)} />
              </section>
            )
          })}

          {course && (
            <form onSubmit={addUnit} className="card flex flex-wrap items-end gap-2.5 p-5">
              <label className="label min-w-0 flex-[1_1_260px]">Add a unit to {course.name}
                <input className="input" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="e.g. Unit 1: Principles of leadership" />
              </label>
              <button className="btn-primary h-11">Add unit</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

/** One topic: tick it off, open it to write notes and keep files. */
function TopicRow({ topic, open, userId, onToggleOpen, onToggleDone, onRename, onDelete, onSaved, onError }: {
  topic: Topic; open: boolean; userId?: string
  onToggleOpen: () => void; onToggleDone: () => void; onRename: () => void; onDelete: () => void
  onSaved: (notes: string) => void; onError: (msg: string) => void
}) {
  const [notes, setNotes] = useState(topic.notes ?? '')
  const [status, setStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved')
  useEffect(() => { setNotes(topic.notes ?? ''); setStatus('saved') }, [topic.id])

  async function save() {
    if (status !== 'unsaved') return
    setStatus('saving')
    const { error } = await supabase.from('study_topics').update({ notes }).eq('id', topic.id)
    if (error) { onError(error.message); setStatus('unsaved'); return }
    onSaved(notes)
    setStatus('saved')
  }

  return (
    <div className="border-t border-line py-3">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={topic.done} onChange={onToggleDone} aria-label={`Done: ${topic.title}`} className="h-5 w-5 shrink-0 accent-[#B8893A]" />
        <button onClick={onToggleOpen} aria-expanded={open} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
          <span className={`truncate text-sm font-medium ${topic.done ? 'text-muted line-through' : ''}`}>{topic.title}</span>
          {topic.notes?.trim() && <span className="pill shrink-0 text-[11px]">Notes</span>}
        </button>
        <button onClick={onToggleOpen} className="shrink-0 cursor-pointer text-xs text-accent-text">{open ? 'Close' : 'Open'}</button>
      </div>

      {open && (
        <div className="mt-3 flex flex-col gap-4 rounded-lg bg-raised p-4">
          <label className="label">
            <span className="flex justify-between"><span>My notes</span><span className="text-[11px] font-normal text-muted">{status === 'saving' ? 'Saving…' : status === 'unsaved' ? 'Not saved yet' : 'Saved'}</span></span>
            {/* Saves when you click away from the box, or with the Save button */}
            <textarea className="input min-h-40 py-2 leading-relaxed" value={notes}
              onChange={(e) => { setNotes(e.target.value); setStatus('unsaved') }} onBlur={save}
              placeholder="Explain the topic in your own words: key ideas, examples, what to remember for the summative." />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button className="btn-primary h-9 px-4 text-sm" disabled={status !== 'unsaved'} onClick={save}>Save notes</button>
            <span className="flex gap-3 text-xs">
              <button className="cursor-pointer text-muted hover:text-text" onClick={onRename}>Rename topic</button>
              <button className="cursor-pointer text-muted hover:text-danger" onClick={onDelete}>Delete topic</button>
            </span>
          </div>
          {userId && <StudyFiles userId={userId} topicId={topic.id} />}
        </div>
      )}
    </div>
  )
}

/** A small "+ Add topic" box at the bottom of each unit. */
function AddTopic({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle('') } }}
      className="mt-2 flex gap-2 border-t border-line pt-3">
      <input className="input min-w-0 flex-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="+ Add a topic" aria-label="New topic" />
      {title.trim() && <button className="btn-ghost h-11 px-3">Add</button>}
    </form>
  )
}
