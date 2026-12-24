import { Check } from 'lucide-react'
import { shortDate } from '../lib/format'
import type { ProjectItem } from './ProjectChecklist'

/** Everything finished on a project, newest day first: the full record of the work that went into it. */
export default function WorkDone({ items, undated = 'Earlier' }: { undated?: string; items: Pick<ProjectItem, 'id' | 'title' | 'notes' | 'area' | 'status' | 'done_on'>[] }) {
  const done = items.filter((i) => i.status === 'done')
  if (done.length === 0) return <p className="text-sm text-muted">Finished work shows here as checklist items are ticked off.</p>

  const days = new Map<string, typeof done>()
  for (const i of done) days.set(i.done_on ?? '', [...(days.get(i.done_on ?? '') ?? []), i])
  // Newest first; work without a recorded date ('') goes last
  const sorted = [...days.entries()].sort(([a], [b]) => b.localeCompare(a))

  return (
    <ol className="flex flex-col gap-6">
      {sorted.map(([day, list]) => (
        <li key={day || 'earlier'} className="grid gap-x-6 gap-y-2 sm:grid-cols-[110px_minmax(0,1fr)]">
          <p className="text-sm font-semibold text-accent-text">{day ? shortDate(day) : undated}</p>
          <ul className="flex flex-col gap-3">
            {list.map((i) => (
              <li key={i.id} className="flex gap-3">
                <Check size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{i.title}{i.area && <span className="ml-2 text-xs font-normal text-muted">{i.area}</span>}</p>
                  {i.notes && <p className="mt-0.5 whitespace-pre-wrap text-sm text-soft">{i.notes}</p>}
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}
