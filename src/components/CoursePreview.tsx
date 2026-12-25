import { CircleCheck, ClipboardCheck, FileText, Headphones, Lock, MessagesSquare, PenLine, Play, Puzzle, type LucideIcon } from 'lucide-react'
import { inkOn, type CourseDesign, type DesignKey } from '../lib/courseDesigns'

/**
 * A drawing of a Moodle course page in one of our course designs, in the client's colour.
 * It only shows things Moodle's standard Boost theme can do, so what the client approves can be built.
 *
 * Sizes are in "em", so the whole page scales together: small on a card, full size on the preview page.
 * Like DesignPreviews.tsx, this file may use hex colours: they are Moodle's colours, not Work Hub's.
 */

interface Row { icon: LucideIcon; name: string; state?: 'done' | 'locked' }
interface Section { title: string; note?: string; current?: boolean; groups?: { name: string; rows: Row[] }[]; rows?: Row[] }

const SECTIONS: Record<DesignKey, Section[]> = {
  academic: [
    { title: 'Module 1: Foundations of leadership', note: 'What leadership is, and how the main theories developed.', rows: [
      { icon: Play, name: 'Video lecture', state: 'done' }, { icon: Headphones, name: 'Podcast version', state: 'done' },
      { icon: FileText, name: 'One-page summary' }, { icon: MessagesSquare, name: 'Discussion' }, { icon: ClipboardCheck, name: 'Module quiz' }] },
    { title: 'Module 2: Leading people', note: 'Motivation, communication and difficult conversations.' },
    { title: 'Module 3: Leading change', note: 'Planning a change and bringing people with you.' },
  ],
  weekly: [
    { title: '2 to 8 February', rows: [{ icon: Play, name: 'Short video', state: 'done' }, { icon: ClipboardCheck, name: 'Quick check', state: 'done' }] },
    { title: '9 to 15 February', current: true, rows: [
      { icon: Play, name: 'Short video', state: 'done' }, { icon: Headphones, name: 'Podcast version' },
      { icon: FileText, name: 'One-page summary' }, { icon: ClipboardCheck, name: 'Quick check' }] },
    { title: '16 to 22 February', note: 'Opens next week.' },
  ],
  occupational: [
    { title: 'Module 1: Plan and organise work', note: 'Learn, Practise and Prove.', groups: [
      { name: 'Learn', rows: [{ icon: Play, name: 'Video', state: 'done' }, { icon: Headphones, name: 'Podcast', state: 'done' }] },
      { name: 'Practise', rows: [{ icon: Puzzle, name: 'Guided activity' }, { icon: PenLine, name: 'Group task' }] },
      { name: 'Prove', rows: [{ icon: ClipboardCheck, name: 'Knowledge test', state: 'locked' }, { icon: FileText, name: 'Evidence upload', state: 'locked' }] }] },
    { title: 'Module 2: Lead a team', note: 'Learn, Practise and Prove.' },
    { title: 'EISA preparation', note: 'Timed practice, past-style tasks and a readiness checklist.' },
  ],
}

const SHAPE: Record<DesignKey, { radius: string; edge: (c: string, current?: boolean) => React.CSSProperties }> = {
  academic: { radius: '.4em', edge: (c) => ({ borderLeft: `.35em solid ${c}` }) },
  weekly: { radius: '1.1em', edge: (c, current) => (current ? { border: `.13em solid ${c}` } : {}) },
  occupational: { radius: '.25em', edge: (c) => ({ borderTop: `.35em solid ${c}` }) },
}

function Activity({ row }: { row: Row }) {
  const Icon = row.icon
  return (
    <div className="flex items-center gap-[.7em] border-t border-[#e6e9ef] py-[.55em]">
      <span className="grid size-[2em] shrink-0 place-items-center rounded-[.4em] bg-[#eef1f6] text-[#4a5364]"><Icon size="1.1em" strokeWidth={1.75} /></span>
      <span className="flex-1">{row.name}</span>
      {row.state === 'done' && <span className="flex items-center gap-[.3em] text-[.85em] text-[#2b6a37]"><CircleCheck size="1.1em" strokeWidth={1.75} />Done</span>}
      {row.state === 'locked' && <span className="flex items-center gap-[.3em] text-[.85em] text-[#5b6472]"><Lock size="1em" strokeWidth={1.75} />Locked</span>}
    </div>
  )
}

/**
 * `view`: designs that open one module per page have two pages to draw, the course front page (names and
 * summaries only) and the inside of a module. The weekly design has everything on one page, so it ignores `view`.
 */
export default function CoursePreview({ design, colour, course, small, view = 'module' }: { design: CourseDesign; colour: string; course?: string; small?: boolean; view?: 'front' | 'module' }) {
  const ink = inkOn(colour)
  const all = SECTIONS[design.key]
  const onePage = design.key === 'weekly'
  const front = !onePage && view === 'front'
  const sections = onePage || front ? all : all.slice(0, 1)
  const { radius, edge } = SHAPE[design.key]
  return (
    <div className="[container-type:inline-size]">
      <div className={`flex flex-col overflow-hidden bg-[#f7f8fa] text-left text-[#1d2330] ${small ? 'aspect-[16/11]' : ''}`}
        style={{ fontSize: small ? '1.75cqw' : 'clamp(13px, 1.7cqw, 16px)', lineHeight: 1.45 }}>
        <div className="flex items-center gap-[1.5em] border-b border-[#dde1e8] bg-white px-[1.5em] py-[.8em]">
          <b>Your logo</b><span className="text-[#5b6472]">Home</span><span className="text-[#5b6472]">My courses</span>
        </div>
        <div className="flex flex-1">
          {/* The course index: hidden on narrow screens, like Moodle does */}
          <div className={`w-[15em] shrink-0 border-r border-[#dde1e8] bg-white p-[1.2em] ${small ? '' : 'max-sm:hidden'}`}>
            {all.map((s, i) => (
              <div key={s.title} className="mb-[.7em] rounded-[.35em] px-[.6em] py-[.4em] text-[.9em]"
                style={(onePage ? s.current : !front && i === 0) ? { background: colour, color: ink } : undefined}>{s.title}</div>
            ))}
          </div>
          <div className="min-w-0 flex-1 p-[1.5em]">
            <div className="mb-[1.2em] px-[1.6em] py-[1.4em]" style={{ background: colour, color: ink, borderRadius: radius }}>
              <div className="text-[1.6em] leading-tight font-bold">{course?.trim() || 'Your course name'}</div>
            </div>
            {sections.map((s) => (
              <div key={s.title} className="mb-[1em] border border-[#d9dee7] bg-white px-[1.3em] py-[1em]" style={{ borderRadius: radius, ...edge(colour, s.current) }}>
                <div className="flex flex-wrap items-center gap-[.6em]">
                  <span className="text-[1.15em] font-bold">{s.title}</span>
                  {s.current && <span className="rounded-full bg-[#eef1f6] px-[.7em] py-[.1em] text-[.8em]">Current week</span>}
                </div>
                {s.note && <div className="mt-[.2em] text-[#4a5364]">{s.note}</div>}
                {!front && s.rows && <div className="mt-[.6em]">{s.rows.map((r) => <Activity key={r.name} row={r} />)}</div>}
                {!front && s.groups?.map((g) => (
                  <div key={g.name} className="mt-[.8em]">
                    <div className="mb-[.2em] font-bold">{g.name}</div>
                    {g.rows.map((r) => <Activity key={r.name} row={r} />)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
