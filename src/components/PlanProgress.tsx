import { planYears, type PlanItem } from '../lib/campuses'

/** One bar per year of the 5-year plan: gold = done, blue = busy, the rest still to come. */
export default function PlanProgress({ items }: { items: PlanItem[] }) {
  if (items.length === 0) return <p className="rounded-lg bg-raised px-4 py-6 text-center text-sm text-muted">Add what should happen each year and the progress shows here.</p>
  const years = [...new Set([...planYears(), ...items.map((i) => i.year)])].sort((a, b) => a - b)
  return (
    <div>
      <p className="mb-2 flex gap-4 text-xs text-soft">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1" />Done</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-2" />Busy</span>
      </p>
      <ul className="flex flex-col gap-2.5">
        {years.map((year) => {
          const list = items.filter((i) => i.year === year)
          const done = list.filter((i) => i.status === 'done').length
          const busy = list.filter((i) => i.status === 'doing').length
          return (
            <li key={year} className="grid grid-cols-[40px_minmax(0,1fr)_104px] items-center gap-3 text-sm">
              <span className="tabular-nums text-soft">{year}</span>
              <span className="flex h-3.5 gap-0.5 overflow-hidden rounded bg-raised" aria-hidden="true">
                {done > 0 && <span className="bg-chart-1" style={{ width: `${(done / list.length) * 100}%` }} />}
                {busy > 0 && <span className="bg-chart-2" style={{ width: `${(busy / list.length) * 100}%` }} />}
              </span>
              <span className="text-xs text-muted">{list.length === 0 ? 'Nothing planned' : `${done} of ${list.length} done${busy ? `, ${busy} busy` : ''}`}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
