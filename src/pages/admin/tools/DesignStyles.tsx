import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DESIGN_STYLES, type DesignStyle } from '../../../lib/designStyles'
import { PREVIEWS } from '../../../components/DesignPreviews'
import { Check, Pause, Play } from 'lucide-react'

/**
 * Design styles (Tools → Design styles): a library of looks we can reuse.
 * Each card has a live preview with a play button, the colours and fonts,
 * and a "Copy design brief" button to paste into Claude or ChatGPT when starting a new design.
 * The styles themselves live in src/lib/designStyles.ts.
 */
export default function DesignStyles() {
  const [tone, setTone] = useState<'all' | 'dark' | 'light'>('all')
  const [playAll, setPlayAll] = useState(false)
  const shown = DESIGN_STYLES.filter((s) => tone === 'all' || s.tone === tone)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted"><Link to="/app/tools" className="text-accent-text no-underline">Tools</Link> › Design styles</p>
          <h1 className="mt-1">Design styles</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Looks we can reuse. Press play to see how each one moves. When you start a new app or website,
            pick a style and copy its brief into Claude or ChatGPT so the design comes out the same.
          </p>
        </div>
        <button type="button" className="btn-ghost h-11 px-5" aria-pressed={playAll} onClick={() => setPlayAll((p) => !p)}>
          {playAll ? <><Pause size={15} strokeWidth={2} aria-hidden="true" />Pause all</> : <><Play size={15} strokeWidth={2} aria-hidden="true" />Play all</>}
        </button>
      </div>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {([['all', 'All styles'], ['dark', 'Dark'], ['light', 'Light']] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tone === k} onClick={() => setTone(k)}
            className={`h-9 cursor-pointer rounded-full border px-4 text-sm transition-colors ${tone === k ? 'border-transparent bg-accent font-semibold text-accent-ink' : 'border-white/10 bg-white/[0.03] text-soft hover:text-text'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-5">
        {shown.map((s) => <StyleCard key={s.key} style={s} playAll={playAll} />)}
      </div>
    </div>
  )
}

function StyleCard({ style: s, playAll }: { style: DesignStyle; playAll: boolean }) {
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<'' | 'yes' | 'no'>('')
  const play = playing || playAll
  const Preview = PREVIEWS[s.key]

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.brief)
      setCopied('yes')
    } catch {
      setCopied('no') // some browsers block the clipboard; the brief is shown under "Details" instead
      setOpen(true)
    }
    window.setTimeout(() => setCopied(''), 2500)
  }

  return (
    <article className="card flex flex-col overflow-hidden p-0">
      <div className="relative">
        {Preview && <Preview play={play} />}
        <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={play}
          aria-label={play ? `Pause the ${s.name} preview` : `Play the ${s.name} preview`}
          className="absolute bottom-3 left-3 inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-black/55 pr-4 pl-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/70">
          <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-white text-[9px] text-black">{play ? <Pause size={10} strokeWidth={2.5} /> : <Play size={10} strokeWidth={2.5} className="translate-x-px" />}</span>
          {play ? 'Pause' : 'Play'}
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl leading-tight">{s.name}</h2>
            <span className="flex shrink-0 gap-1.5">
              {s.current && <span className="pill bg-gold text-badge-ink">In use</span>}
              <span className="pill bg-white/[0.06] text-soft capitalize">{s.tone}</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">{s.aka}</p>
        </div>
        <p className="text-sm text-soft">{s.mood}</p>

        {/* The palette: hover or tap a dot to see its name and code. */}
        <div className="flex flex-wrap gap-1.5" aria-label="Colours">
          {s.palette.map((c) => (
            <span key={c.hex} title={`${c.name} ${c.hex}`} className="size-7 rounded-full border border-white/15" style={{ background: c.hex }}>
              <span className="sr-only">{c.name} {c.hex}</span>
            </span>
          ))}
        </div>
        <p className="text-xs text-muted"><b className="font-semibold text-soft">Best for:</b> {s.bestFor}</p>

        <div className={`ks-fold`} data-open={open}>
          <div>
            <dl className="mt-1 grid gap-2 text-xs">
              <div><dt className="font-semibold text-soft">Fonts</dt><dd className="text-muted">{s.fonts}</dd></div>
              <div><dt className="font-semibold text-soft">Shapes</dt><dd className="text-muted">{s.shapes}</dd></div>
              <div><dt className="font-semibold text-soft">Movement</dt><dd className="text-muted">{s.motion}</dd></div>
              <div>
                <dt className="font-semibold text-soft">Design brief</dt>
                <dd><pre className="mt-1 max-h-64 overflow-auto rounded-xl border border-white/[0.07] bg-black/25 p-3 font-sans text-[11px] leading-relaxed whitespace-pre-wrap text-soft">{s.brief}</pre></dd>
              </div>
              <div>
                <dt className="font-semibold text-soft">Colour codes</dt>
                <dd className="text-muted">{s.palette.map((c) => `${c.name} ${c.hex}`).join(' · ')}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <button type="button" className="btn-primary h-9 px-4 text-xs" onClick={copy}>
            {copied === 'yes' ? <><Check size={14} strokeWidth={2} aria-hidden="true" />Copied</> : 'Copy design brief'}
          </button>
          <button type="button" className="btn-ghost h-9 px-4 text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide details' : 'Details'}
          </button>
          <span role="status" className="text-xs text-muted">{copied === 'no' ? 'Copy didn’t work here — select the brief in Details.' : ''}</span>
        </div>
      </div>
    </article>
  )
}
