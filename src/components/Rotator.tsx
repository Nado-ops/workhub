import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

/**
 * Shows one "slide" at a time and moves on by itself every few seconds.
 * Used by the leave balance card (HR) and the pipeline card (Overview).
 *
 * - Pauses while the mouse is over it or it has keyboard focus.
 * - Any click, tap or swipe takes over: it stops turning for 20 seconds, then carries on.
 * - The pause button stops it until you press ▶ again.
 * - People who've asked their device for "reduce motion" never get auto-rotation.
 * - ‹ › buttons, the dots, a swipe on a phone or the left/right arrow keys move it by hand.
 */
// Small pause / play icons (the ⏸ character doesn't show in every font).
const Pause = () => <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="currentColor"><rect x="2" y="1.5" width="2.8" height="9" rx="0.8" /><rect x="7.2" y="1.5" width="2.8" height="9" rx="0.8" /></svg>
const Play = () => <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="currentColor"><path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5z" /></svg>

export default function Rotator({ count, labels, interval = 6000, compact = false, bare = false, header, children }: {
  count: number
  /** One short name per slide, read out by screen readers on the dots. */
  labels: string[]
  interval?: number
  compact?: boolean
  /** No grey box or padding, for when it already sits inside a card. */
  bare?: boolean
  /** Left side of the top row, e.g. the slide's title. */
  header: (i: number) => ReactNode
  children: (i: number) => ReactNode
}) {
  const [i, setI] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [stopped, setStopped] = useState(false)        // ⏸ pressed
  const [heldUntil, setHeldUntil] = useState(0)         // after a manual move, wait before turning again
  const [now, setNow] = useState(() => Date.now())
  const touchX = useRef<number | null>(null)
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const index = count ? Math.min(i, count - 1) : 0
  const auto = count > 1 && !reduceMotion && !stopped

  // One timer: every `interval`, move on unless something is pausing us.
  useEffect(() => {
    if (!auto) return
    const t = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (hovered || at < heldUntil) return
      setI((cur) => (cur + 1) % count)
    }, interval)
    return () => clearInterval(t)
  }, [auto, hovered, heldUntil, interval, count])

  if (count === 0) return null

  /** A move made by the person: go there and hold still for a while. */
  function jump(to: number) {
    setI(((to % count) + count) % count)
    setHeldUntil(Date.now() + 20_000)
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') { e.preventDefault(); jump(index + 1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); jump(index - 1) }
  }
  const paused = hovered || now < heldUntil

  return (
    <div
      className={`rounded-xl ${bare ? '' : `bg-well ${compact ? 'p-3' : 'p-4'}`} ${compact ? 'text-xs' : ''} outline-none focus-visible:ring-2 focus-visible:ring-accent`}
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      onKeyDown={onKey}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; setHeldUntil(Date.now() + 20_000) }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        if (Math.abs(dx) > 40) jump(index + (dx < 0 ? 1 : -1)) // swipe left = next
        touchX.current = null
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{header(index)}</div>
        {count > 1 && (
          <span className="flex shrink-0 gap-1">
            {!reduceMotion && (
              <button type="button" className="btn-ghost h-7 w-7 p-0" onClick={() => setStopped(!stopped)}
                aria-label={stopped ? 'Start turning' : 'Stop turning'} title={stopped ? 'Start turning' : 'Stop turning'}>
                {stopped ? <Play /> : <Pause />}
              </button>
            )}
            <button type="button" className="btn-ghost h-7 w-7 p-0 text-sm" onClick={() => jump(index - 1)} aria-label="Previous">‹</button>
            <button type="button" className="btn-ghost h-7 w-7 p-0 text-sm" onClick={() => jump(index + 1)} aria-label="Next">›</button>
          </span>
        )}
      </div>

      {/* Screen readers hear the new slide only when the person moved it, not every 6 seconds */}
      <div aria-live={auto && !paused ? 'off' : 'polite'}>{children(index)}</div>

      {count > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {labels.map((label, k) => (
            <button
              key={label} type="button" onClick={() => jump(k)}
              aria-label={`Show ${label}`} aria-current={k === index}
              className={`h-1.5 cursor-pointer rounded-full transition-all ${k === index ? 'w-4 bg-accent' : 'w-1.5 bg-line-2'}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
