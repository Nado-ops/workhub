/**
 * A half-circle gauge with tick marks and a needle (the "Monthly target" dial in the reference).
 * `value` is 0–100. The pink arc and the needle sweep in when the page opens.
 */
export default function Gauge({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  const cx = 150, cy = 140, r = 100
  // Angle runs from 180° (left, 0%) to 0° (right, 100%).
  const at = (pct: number, radius: number) => {
    const a = Math.PI * (1 - pct / 100)
    return [cx + radius * Math.cos(a), cy - radius * Math.sin(a)]
  }
  const arc = (from: number, to: number) => {
    const [x1, y1] = at(from, r)
    const [x2, y2] = at(to, r)
    return `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`
  }
  const [nx, ny] = at(v, r - 48) // a short needle, so it doesn't run through the number
  const len = Math.PI * r // length of the half circle, for the draw-in animation

  return (
    <svg viewBox="0 0 300 170" className="mx-auto block w-full max-w-[320px]" role="img" aria-label={`${label}: ${v}%`}>
      <defs>
        <linearGradient id="ks-gauge" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#8E3B78" />
          <stop offset="100%" stopColor="var(--color-accent)" />
        </linearGradient>
      </defs>
      {/* Tick marks around the outside; the long ones mark 0, 50 and 100%. */}
      {Array.from({ length: 11 }, (_, i) => {
        const pct = i * 10
        const long = pct % 50 === 0
        const [x1, y1] = at(pct, r + 16)
        const [x2, y2] = at(pct, r + (long ? 30 : 24))
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.35)" strokeWidth={long ? 2 : 1.5} strokeLinecap="round" />
      })}
      <path d={arc(0, 100)} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={22} strokeLinecap="round" />
      {v > 0 && (
        <path d={arc(0, v)} fill="none" stroke="url(#ks-gauge)" strokeWidth={22} strokeLinecap="round"
          className="ks-draw" style={{ '--len': len } as React.CSSProperties} />
      )}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--color-text)" strokeWidth={3} strokeLinecap="round" className="ks-fade" />
      <circle cx={cx} cy={cy} r={7} fill="var(--color-text)" />
      <text x={cx} y={cy - 62} textAnchor="middle" fontFamily="var(--font-display)" fontSize={38} fill="var(--color-text)">{v}%</text>
    </svg>
  )
}
