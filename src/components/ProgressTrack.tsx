import type { ItemStatus, ProjectItem } from './ProjectChecklist'

const PARTS: { key: ItemStatus; label: string; bar: string }[] = [
  { key: 'done', label: 'done', bar: 'bg-success' },
  { key: 'doing', label: 'in progress', bar: 'bg-info' },
  { key: 'waiting', label: 'waiting', bar: 'bg-warn' },
  { key: 'todo', label: 'to do', bar: 'bg-line-2' },
]

/** One bar for the whole checklist: done, in progress, waiting and to do, each as wide as its share. */
export default function ProgressTrack({ items }: { items: Pick<ProjectItem, 'status'>[] }) {
  const parts = PARTS.map((p) => ({ ...p, n: items.filter((i) => i.status === p.key).length })).filter((p) => p.n > 0)
  return (
    <div>
      <div className="flex h-2.5 gap-1" aria-hidden="true">
        {parts.map((p) => <span key={p.key} className={`rounded-full ${p.bar}`} style={{ flex: p.n }} />)}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span className={`size-2 rounded-full ${p.bar}`} aria-hidden="true" />
            <span><b className="tabular-nums text-text">{p.n}</b> {p.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
