import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'

/**
 * A box that scrolls its contents slowly by itself, like a ticker on a wall screen,
 * but only when the contents are taller than the box. Short lists just sit still.
 *
 * - Pauses while the mouse is over it, while something inside has focus, or after
 *   someone scrolls it by hand (for 15 seconds), so it never fights the reader.
 * - Stops for 3 seconds at the bottom, then glides back to the top and starts again.
 * - A small pause/play button, and no auto-scroll at all for people who ask for
 *   reduced motion (they can still scroll by hand).
 */
export default function AutoScroll({ children, maxHeight = 480, speed = 18, label }: {
  children: ReactNode
  maxHeight?: number // px — taller content starts scrolling
  speed?: number     // px per second
  label: string      // for screen readers, e.g. "Team list"
}) {
  const box = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)
  const [paused, setPaused] = useState(false)
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  // Is there anything to scroll? Re-check when the contents or the window change size.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => setOverflowing(el.scrollHeight > el.clientHeight + 4)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = box.current
    if (!el || !overflowing || paused || reduceMotion) return
    let frame = 0
    let last = performance.now()
    let holdUntil = 0            // a moment to rest (at the bottom, or after a hand scroll)
    let hovering = false
    let pos = el.scrollTop       // keep our own position: scrollTop rounds to whole pixels

    const onEnter = () => { hovering = true }
    const onLeave = () => { hovering = false }
    const onHand = () => { holdUntil = performance.now() + 15000; pos = el.scrollTop }
    el.addEventListener('mouseenter', onEnter)
    el.addEventListener('mouseleave', onLeave)
    el.addEventListener('wheel', onHand, { passive: true })
    el.addEventListener('touchstart', onHand, { passive: true })

    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const busy = hovering || el.contains(document.activeElement) || now < holdUntil
      if (!busy) {
        const bottom = el.scrollHeight - el.clientHeight
        if (pos >= bottom - 1) {
          // Reached the end: rest, then glide back to the top.
          holdUntil = now + 3000
          pos = 0
          el.scrollTo({ top: 0, behavior: 'smooth' })
        } else {
          pos = Math.min(bottom, pos + speed * dt)
          el.scrollTop = pos
        }
      } else if (now >= holdUntil) {
        pos = el.scrollTop
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('mouseenter', onEnter)
      el.removeEventListener('mouseleave', onLeave)
      el.removeEventListener('wheel', onHand)
      el.removeEventListener('touchstart', onHand)
    }
  }, [overflowing, paused, reduceMotion, speed])

  return (
    <div className="relative">
      <div ref={box} className="overflow-y-auto" style={{ maxHeight }} aria-label={label} role="region" tabIndex={overflowing ? 0 : undefined}>
        <div>{children}</div>
      </div>
      {overflowing && !reduceMotion && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="absolute right-1 bottom-1 grid size-7 place-items-center rounded-full border border-white/10 bg-panel/90 text-muted hover:text-text"
          aria-label={paused ? 'Start scrolling the list' : 'Stop scrolling the list'}
        >
          {paused ? <Play size={13} strokeWidth={1.75} /> : <Pause size={13} strokeWidth={1.75} />}
        </button>
      )}
    </div>
  )
}
