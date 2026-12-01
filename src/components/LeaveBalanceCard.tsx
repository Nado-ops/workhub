import { useRef, useState, type KeyboardEvent, type TouchEvent } from 'react'
import type { Balance } from '../lib/leave'

/**
 * A small card that shows one leave type at a time (annual, sick, family…).
 * Move between types with the ‹ › arrows, the dots, a swipe on a phone,
 * or the left/right arrow keys. It doesn't turn by itself, so the number
 * you're reading never changes under you.
 */
export default function LeaveBalanceCard({ balances, compact = false }: { balances: Balance[]; compact?: boolean }) {
  const [i, setI] = useState(0)
  const touchX = useRef<number | null>(null)
  if (balances.length === 0) return null

  const n = balances.length
  const go = (step: number) => setI((cur) => (cur + step + n) % n) // wraps round at both ends
  const b = balances[Math.min(i, n - 1)]
  const low = b.left !== null && b.allowance !== null && b.left < Math.min(3, b.allowance)
  const pct = b.allowance ? Math.min(100, Math.max(0, (b.used / b.allowance) * 100)) : 0
  const plural = (d: number) => `${d} ${d === 1 ? 'day' : 'days'}`

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
  }
  function onTouchEnd(e: TouchEvent) {
    if (touchX.current === null) return
    const dx = e.changedTouches[0].clientX - touchX.current
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1) // swipe left = next
    touchX.current = null
  }

  return (
    <div
      className={`rounded-xl bg-well ${compact ? 'p-3 text-xs' : 'p-4'} outline-none focus-visible:ring-2 focus-visible:ring-accent`}
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      aria-label="Leave balances"
      onKeyDown={onKey}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX }}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted">{b.label}{b.left !== null ? ' left' : ' taken'}</p>
        {n > 1 && (
          <span className="flex shrink-0 gap-1">
            <button type="button" className="btn-ghost h-7 w-7 p-0 text-sm" onClick={() => go(-1)} aria-label="Previous leave type">‹</button>
            <button type="button" className="btn-ghost h-7 w-7 p-0 text-sm" onClick={() => go(1)} aria-label="Next leave type">›</button>
          </span>
        )}
      </div>

      {/* aria-live: screen readers read the new type out when you move */}
      <div aria-live="polite">
        <p className={`mt-1 font-semibold ${compact ? 'text-base' : 'text-2xl'} ${low ? 'text-warn' : ''}`}>
          {b.left !== null ? `${plural(b.left)}` : plural(b.used)}
          {compact && b.allowance !== null && <span className="font-normal text-muted"> of {b.allowance}</span>}
        </p>
        <p className="text-xs text-muted">
          {b.allowance !== null && !compact ? `of ${b.allowance} · ` : ''}{b.period}
          {b.waiting > 0 ? ` · ${plural(b.waiting)} waiting` : ''}
        </p>
        {b.allowance !== null && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div className={`h-full rounded-full ${low ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      {n > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {balances.map((x, k) => (
            <button
              key={x.type} type="button" onClick={() => setI(k)}
              aria-label={`Show ${x.label}`} aria-current={k === i}
              className={`h-1.5 cursor-pointer rounded-full transition-all ${k === i ? 'w-4 bg-accent' : 'w-1.5 bg-line-2'}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
