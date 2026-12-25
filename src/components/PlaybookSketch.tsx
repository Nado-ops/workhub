import type { ReactNode } from 'react'
import { Check, FileText, Headphones, Image, Play, Upload, UserRound, Users, Video } from 'lucide-react'
import type { SketchKind } from '../lib/moodlePlaybook'

/** A small drawing of what learners see for each kind of activity. It's a sketch, not a real screenshot. */

const Line = ({ w = '100%', strong }: { w?: string; strong?: boolean }) => (
  <span className={`block h-2 rounded-full ${strong ? 'bg-white/25' : 'bg-white/10'}`} style={{ width: w }} />
)
const Box = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
  <div className={`rounded-lg border border-line-2 bg-raised p-3 ${className}`}>{children}</div>
)
const Tick = ({ on }: { on?: boolean }) => (
  <span className={`grid size-4 shrink-0 place-items-center rounded-full border ${on ? 'border-transparent bg-success text-on-solid' : 'border-line-2'}`}>
    {on && <Check size={11} strokeWidth={2.5} />}
  </span>
)
const stroke = { strokeWidth: 1.75 }

const SKETCHES: Record<SketchKind, ReactNode> = {
  video: <><Box className="grid aspect-video place-items-center"><span className="grid size-11 place-items-center rounded-full bg-accent text-accent-ink"><Play size={18} {...stroke} /></span></Box><Line w="85%" /><Line w="60%" /></>,
  audio: <><Box className="flex items-center gap-3"><Headphones size={20} {...stroke} className="text-accent-text" /><span className="h-1.5 flex-1 rounded-full bg-white/10"><span className="block h-full w-2/5 rounded-full bg-accent" /></span><span className="text-xs text-muted">12:40</span></Box><span className="text-xs text-muted">Transcript</span><Line /><Line w="90%" /><Line w="70%" /></>,
  document: <Box className="flex flex-col gap-2.5 p-4"><FileText size={20} {...stroke} className="text-accent-text" /><Line w="50%" strong /><Line /><Line w="92%" /><Line w="75%" /></Box>,
  wiki: <><div className="flex gap-2 text-xs"><span className="rounded-md bg-accent-soft px-2 py-1 text-accent-text">View</span><span className="px-2 py-1 text-muted">Edit</span><span className="px-2 py-1 text-muted">History</span></div><Box className="flex flex-col gap-2.5"><Line w="45%" strong /><Line /><Line w="80%" /><Line w="35%" strong /><Line w="90%" /></Box></>,
  groups: <><div className="grid grid-cols-3 gap-2">{['Group A', 'Group B', 'Group C'].map((g) => <Box key={g} className="flex flex-col items-center gap-1.5 text-xs text-soft"><Users size={18} {...stroke} className="text-accent-text" />{g}</Box>)}</div><Box className="flex items-center gap-2 text-xs text-soft"><Upload size={16} {...stroke} />One submission for the group</Box></>,
  thread: <>{[0, 1, 2].map((i) => <Box key={i} className={`flex gap-3 ${i ? 'ml-6' : ''}`}><UserRound size={18} {...stroke} className="shrink-0 text-accent-text" /><span className="flex flex-1 flex-col gap-2 pt-1"><Line w="40%" strong /><Line w={i ? '70%' : '95%'} /></span></Box>)}</>,
  question: <Box className="flex flex-col gap-3"><Line w="80%" strong />{[0, 1, 2, 3].map((i) => <span key={i} className="flex items-center gap-2.5"><Tick on={i === 1} /><Line w={`${70 - i * 9}%`} /></span>)}</Box>,
  match: <Box className="flex flex-col gap-2.5 text-xs text-soft">{[['Vision', 'Where we are going'], ['Mission', 'Why we exist'], ['Values', 'How we behave']].map(([a, b]) => <span key={a} className="grid grid-cols-[1fr_1.4fr] items-center gap-3"><span className="font-semibold">{a}</span><span className="rounded-md border border-line-2 px-2 py-1.5">{b}</span></span>)}</Box>,
  drag: <><Box className="relative grid aspect-[2/1] place-items-center"><Image size={30} {...stroke} className="text-muted" /><span className="absolute top-3 left-3 rounded-md bg-accent px-2 py-1 text-xs text-accent-ink">Label 1</span><span className="absolute right-4 bottom-3 h-6 w-16 rounded-md border border-dashed border-accent" /></Box><div className="flex gap-2"><span className="rounded-md border border-line-2 bg-raised px-2 py-1 text-xs text-soft">Label 2</span><span className="rounded-md border border-line-2 bg-raised px-2 py-1 text-xs text-soft">Label 3</span></div></>,
  upload: <><Line w="60%" strong /><Line w="90%" /><Box className="grid place-items-center gap-2 border-dashed py-6 text-xs text-soft"><Upload size={20} {...stroke} className="text-accent-text" />Add your file here</Box></>,
  rubric: <Box className="grid grid-cols-4 gap-1.5 text-center text-xs text-soft"><span className="text-left">Criteria</span><span>Not yet</span><span>Good</span><span>Excellent</span>{[2, 1, 2].flatMap((hit, r) => [<span key={`c${r}`} className="self-center"><Line w="80%" strong /></span>, ...[0, 1, 2].map((c) => <span key={`${r}${c}`} className={`h-7 rounded-md ${c === hit ? 'bg-accent' : 'bg-white/10'}`} />)])}</Box>,
  live: <div className="grid grid-cols-[2fr_1fr] gap-2"><Box className="grid aspect-[4/3] place-items-center"><Video size={26} {...stroke} className="text-accent-text" /></Box><div className="grid gap-2">{[0, 1, 2].map((i) => <Box key={i} className="grid place-items-center p-1.5"><UserRound size={16} {...stroke} className="text-muted" /></Box>)}</div></div>,
  interactive: <Box className="relative aspect-video"><span className="absolute inset-x-6 top-1/2 flex -translate-y-1/2 flex-col gap-2.5 rounded-lg bg-panel p-3"><Line w="75%" strong /><span className="flex gap-2"><span className="rounded-md bg-accent px-3 py-1 text-xs text-accent-ink">Yes</span><span className="rounded-md border border-line-2 px-3 py-1 text-xs text-soft">No</span></span></span></Box>,
  form: <Box className="flex flex-col gap-3"><Line w="70%" strong /><span className="flex gap-2">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`grid size-7 place-items-center rounded-md text-xs ${n === 4 ? 'bg-accent text-accent-ink' : 'border border-line-2 text-soft'}`}>{n}</span>)}</span><Line w="55%" strong /><span className="h-10 rounded-md border border-line-2" /></Box>,
  ticks: <>{[true, true, false].map((on, i) => <Box key={i} className="flex items-center gap-3"><Tick on={on} /><Line w={`${80 - i * 12}%`} strong={on} /></Box>)}</>,
}

export default function PlaybookSketch({ kind }: { kind: SketchKind }) {
  return (
    <figure className="m-0">
      <div aria-hidden="true" className="flex flex-col gap-2.5 rounded-xl border border-line bg-well p-4">{SKETCHES[kind]}</div>
      <figcaption className="mt-2 text-xs text-muted">A sketch of what learners see. Your site’s colours will differ.</figcaption>
    </figure>
  )
}
