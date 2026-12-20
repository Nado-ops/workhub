import { useState } from 'react'

/**
 * Horizontal bars for one series, one row per item (e.g. pipeline value by stage).
 * The value sits at the end of each bar, so no axis is needed. Hover a row to highlight it.
 */
export default function BarList({ rows, format = (n: number) => n.toLocaleString('en-ZA'), note, empty = 'Nothing to show yet.' }: {
  rows: { label: string; value: number; sub?: string }[]
  format?: (n: number) => string
  /** Short text under the bars, e.g. what's counted. */
  note?: string
  /** Shown instead of empty bars when every value is 0. */
  empty?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (rows.every((r) => r.value === 0)) return <p className="rounded-lg bg-raised px-4 py-6 text-center text-sm text-muted">{empty}</p>
  return (
    <div role="list">
      {rows.map((r, i) => (
        <div key={r.label} role="listitem" aria-label={`${r.label}: ${format(r.value)}${r.sub ? `, ${r.sub}` : ''}`}
          className={`grid grid-cols-[112px_1fr] items-center gap-3 rounded-md px-1 py-1.5 ${hover === i ? 'bg-raised' : ''}`}
          onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
          <span className="truncate text-sm text-soft">{r.label}</span>
          <span className="flex min-w-0 items-center gap-2">
            {/* Square at the left (the baseline), 4px round at the data end, 20px thick.
                The longest bar takes 50% of the row so its number and "1 deal" still fit after it. */}
            <span className="h-5 shrink-0 rounded-r bg-chart-1" style={{ width: `${(r.value / max) * 50}%`, minWidth: r.value ? 3 : 0 }} />
            <span className="whitespace-nowrap text-sm font-medium text-text">{format(r.value)}</span>
            {r.sub && <span className="whitespace-nowrap text-xs text-muted">{r.sub}</span>}
          </span>
        </div>
      ))}
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    </div>
  )
}
