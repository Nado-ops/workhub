import { useEffect, useRef, useState } from 'react'

/**
 * Column chart for one or two series (e.g. opened vs solved).
 * Plain SVG, no chart library. Hover a column for its numbers, or open the table view.
 * Colours: pink and amber (one series: quiet plum with the latest column in pink).
 */
export const SERIES = ['var(--color-chart-1)', 'var(--color-chart-2)'] // pink, amber (src/index.css)

export interface Series { name: string; values: number[] }

const H = 200 // plot height in px
const PAD = { top: 18, right: 8, bottom: 26, left: 40 }

/** A rounded-top column path that stays square at the baseline. */
function column(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

/** Clean tick values: 0, step, 2·step… up to just past max. */
function ticks(max: number) {
  // Whole numbers only (no half tickets), and at least 0–4 so one ticket doesn't fill the chart.
  if (max <= 4) return [0, 1, 2, 3, 4]
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && Number.isInteger(s)) ?? raw)
  const out: number[] = []
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(v)
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step)
  return out
}

const fmt = (n: number) => n >= 10000 ? `${Math.round(n / 1000)}K` : n.toLocaleString('en-ZA')

export default function ColumnChart({ labels, series, unit = '', format = (n: number) => n.toLocaleString('en-ZA'), empty = 'Nothing to show yet.' }: {
  labels: string[]
  series: Series[]
  /** Added after the number in the tooltip and table, e.g. " tickets". */
  unit?: string
  format?: (n: number) => string
  /** Shown instead of an empty grid when every value is 0. */
  empty?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(520)
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)

  useEffect(() => {
    if (!wrap.current) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)))
    ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [])

  const max = Math.max(0, ...series.flatMap((s) => s.values))
  const tk = ticks(max)
  const top = tk[tk.length - 1]
  const plotW = width - PAD.left - PAD.right
  const band = plotW / labels.length
  const gap = 2
  // One series: wide columns like the reference. Two series: narrower, side by side.
  const barW = series.length === 1 ? Math.min(44, band * 0.55) : Math.min(24, (band * 0.7 - gap * (series.length - 1)) / series.length)
  const groupW = barW * series.length + gap * (series.length - 1)
  const y = (v: number) => PAD.top + H - (v / top) * H

  return (
    <div ref={wrap} className="relative">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
        {series.length > 1 && max > 0 && series.map((s, i) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} />{s.name}
          </span>
        ))}
        {max > 0 && <button type="button" className="ml-auto text-xs text-muted underline-offset-2 hover:underline" onClick={() => setTable(!table)}>
          {table ? 'Show chart' : 'Show table'}
        </button>}
      </div>

      {max === 0 ? (
        <p className="mt-3 rounded-lg bg-raised px-4 py-6 text-center text-sm text-muted">{empty}</p>
      ) : table ? (
        <table className="mt-3 w-full border-collapse text-sm">
          <thead><tr><th className="th px-0" />{series.map((s) => <th key={s.name} className="th text-right">{s.name}</th>)}</tr></thead>
          <tbody>{labels.map((l, i) => (
            <tr key={l}><td className="td px-0">{l}</td>{series.map((s) => <td key={s.name} className="td text-right">{format(s.values[i])}</td>)}</tr>
          ))}</tbody>
        </table>
      ) : (
        <svg width={width} height={H + PAD.top + PAD.bottom} className="mt-2 block" role="img"
          aria-label={labels.map((l, i) => `${l}: ${series.map((s) => `${s.name} ${format(s.values[i])}`).join(', ')}`).join('; ')}
          onMouseLeave={() => setHover(null)}>
          {tk.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-muted)">{fmt(t)}</text>
            </g>
          ))}
          {labels.map((l, i) => {
            const x0 = PAD.left + band * i + (band - groupW) / 2
            return (
              <g key={l}>
                {hover === i && <rect x={PAD.left + band * i} y={PAD.top} width={band} height={H} fill="var(--color-raised)" />}
                {series.map((s, si) => {
                  const v = s.values[i]
                  const h = Math.max(v > 0 ? 2 : 0, y(0) - y(v))
                  // With one series, older columns are quiet plum and the latest one is bright pink.
                  const fill = series.length === 1 && i < labels.length - 1 ? 'var(--color-chart-quiet)' : SERIES[si]
                  return <path key={s.name} d={column(x0 + si * (barW + gap), y(0) - h, barW, h)} fill={fill} />
                })}
                <text x={PAD.left + band * i + band / 2} y={PAD.top + H + 17} textAnchor="middle" fontSize={11} fill="var(--color-muted)">{l}</text>
                {/* Hit area covers the whole band, bigger than the columns. */}
                <rect x={PAD.left + band * i} y={PAD.top} width={band} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            )
          })}
          <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} stroke="var(--color-line-2)" strokeWidth={1} />
        </svg>
      )}

      {!table && max > 0 && hover !== null && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-md"
          style={{ left: Math.min(width - 150, Math.max(0, PAD.left + band * hover + band / 2 - 70)), top: 28 }}>
          <p className="font-medium text-text">{labels[hover]}</p>
          {series.map((s, si) => (
            <p key={s.name} className="mt-1 flex items-center gap-1.5 text-soft">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SERIES[si] }} />
              {s.name}: <b className="text-text">{format(s.values[hover])}{unit}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
