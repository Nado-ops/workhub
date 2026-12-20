import { useEffect, useRef, useState } from 'react'

/**
 * A smooth line with a soft pink glow underneath (the "commission this month" chart in the reference).
 * Plain SVG, no chart library. Hover anywhere to see the value for that point.
 */

const H = 220 // plot height in px
const PAD = { top: 14, right: 12, bottom: 26, left: 40 }

/** Turn points into a smooth curve (Catmull-Rom spline drawn as Bézier curves). */
function smooth(points: [number, number][]) {
  if (points.length < 2) return ''
  let d = `M${points[0][0]},${points[0][1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    // Keep the bends between the two points' heights, so the line never dips below 0 or overshoots a peak.
    const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1])
    const clamp = (v: number) => Math.min(hi, Math.max(lo, v))
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)]
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`
  }
  return d
}

/** Four even steps from 0 to a round number just above the biggest value. */
function ticks(max: number) {
  if (max <= 4) return [0, 1, 2, 3, 4]
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  return [0, step, step * 2, step * 3, step * 4]
}

const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}K` : n.toLocaleString('en-ZA'))

export default function AreaChart({ labels, values, format = (n: number) => n.toLocaleString('en-ZA'), label }: {
  labels: string[]
  values: number[]
  format?: (n: number) => string
  /** What the numbers are, read out by screen readers, e.g. "Tickets solved per week". */
  label: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    if (!wrap.current) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)))
    ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [])

  const tk = ticks(Math.max(0, ...values))
  const top = tk[tk.length - 1]
  const plotW = width - PAD.left - PAD.right
  const x = (i: number) => PAD.left + (labels.length < 2 ? plotW / 2 : (plotW * i) / (labels.length - 1))
  const y = (v: number) => PAD.top + H - (v / top) * H
  const pts = values.map((v, i) => [x(i), y(v)] as [number, number])
  const line = smooth(pts)
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1][0]},${y(0)} L${pts[0][0]},${y(0)} Z` : ''

  return (
    <div ref={wrap} className="relative">
      <svg width={width} height={H + PAD.top + PAD.bottom} className="block" role="img"
        aria-label={`${label}: ${labels.map((l, i) => `${l} ${format(values[i])}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const i = Math.round(((e.clientX - box.left - PAD.left) / plotW) * (labels.length - 1))
          setHover(Math.min(labels.length - 1, Math.max(0, i)))
        }}>
        <defs>
          <linearGradient id="ks-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {tk.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" />
            <text x={PAD.left - 10} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10} fill="var(--color-muted)">{short(t)}</text>
          </g>
        ))}
        {area && <path d={area} fill="url(#ks-area)" className="ks-fade" />}
        {line && <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth={2.2} strokeLinecap="round" className="ks-draw" style={{ '--len': 2000 } as React.CSSProperties} />}
        {labels.map((l, i) => (plotW / labels.length < 52 && i % 2 === 1) ? null : (
          <text key={l + i} x={x(i)} y={PAD.top + H + 18} textAnchor="middle" fontSize={10} fill="var(--color-muted)">{l}</text>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 4" />
            <circle cx={x(hover)} cy={y(values[hover])} r={5} fill="var(--color-text)" stroke="var(--color-accent)" strokeWidth={2.5} />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-xl border border-white/10 bg-panel/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur"
          style={{ left: x(hover), top: Math.max(0, y(values[hover]) - 46) }}>
          <span className="text-muted">{labels[hover]} · </span><b>{format(values[hover])}</b>
        </div>
      )}
    </div>
  )
}
