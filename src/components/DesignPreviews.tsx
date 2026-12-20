import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChartColumn, GraduationCap, Rocket, ShieldCheck, type LucideIcon } from 'lucide-react'

/**
 * Live mini previews for the design style library (Tools → Design styles).
 * Each preview is a tiny screen drawn in that style. When `play` is on, its animations run
 * (the CSS lives in src/index.css under "Design style previews", all classes start with "ds-").
 *
 * The colours here are each STYLE's own colours, not Work Hub's tokens — that's the whole point
 * of a preview — so hex values are allowed in this one file.
 */

type Preview = (props: { play: boolean }) => ReactNode

/** Shared frame: a 16:10 box that turns the animations on or off. */
function Frame({ play, style, children }: { play: boolean; style: CSSProperties; children: ReactNode }) {
  return (
    <div data-play={play} className="ds-frame relative aspect-[16/10] w-full overflow-hidden" style={style}>
      {children}
    </div>
  )
}

/** The Keystone dashboard layout, drawn in a given colour set (used by Keystone plum and Navy glass). */
interface DashColours { bg: string; panelFrom: string; panelTo: string; rail: string; railBtnFrom: string; railBtnTo: string; accent: string; card: string; text: string }
function Dashboard({ play, c }: { play: boolean; c: DashColours }) {
  return (
  <Frame play={play} style={{ background: c.bg, ['--ds-card' as string]: c.card }}>
    {[...Array(14)].map((_, i) => (
      <span key={i} className="ds-star absolute size-[2px] rounded-full bg-white" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, animationDelay: `${(i % 5) * 0.6}s` }} />
    ))}
    {/* side panel with rail and the sliding notch */}
    <div className="absolute top-[6%] bottom-[6%] left-[3%] flex w-[30%] overflow-hidden rounded-[14px] border border-white/10">
      <div className="relative flex-1 p-[6%]" style={{ background: `linear-gradient(180deg, ${c.panelFrom}, ${c.panelTo})` }}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="absolute right-[10%] left-[8%] h-[12%] rounded-full bg-white/10" style={{ top: `${18 + i * 18}%` }} />
        ))}
        {/* the white notch: glides from item to item while playing */}
        <span className="ds-notch absolute top-[18%] right-0 left-[8%] h-[12%] rounded-l-full" style={{ background: c.rail }} />
      </div>
      <div className="w-[22%] pt-[10%]" style={{ background: c.rail }}>
        <span className="mx-auto block size-[60%] rounded-md" style={{ background: `linear-gradient(180deg, ${c.railBtnFrom}, ${c.railBtnTo})` }} />
      </div>
    </div>
    {/* serif title + glass cards */}
    <p className="absolute top-[9%] left-[38%] text-[clamp(10px,2.4vw,20px)] leading-none" style={{ fontFamily: 'var(--font-display)', color: c.text }}>Good afternoon</p>
    <div className="ds-rise absolute top-[24%] left-[38%] h-[44%] w-[37%] rounded-[10px] border border-white/10 bg-[var(--ds-card)] backdrop-blur">
      <svg viewBox="0 0 100 50" className="absolute inset-x-[6%] bottom-[8%] w-[88%]" aria-hidden="true">
        <path className="ds-line" d="M0,40 C15,38 20,30 35,32 S55,18 70,20 S90,12 100,14" fill="none" stroke={c.accent} strokeWidth="2" />
      </svg>
    </div>
    <div className="ds-rise absolute top-[24%] right-[4%] h-[44%] w-[19%] rounded-[10px] border border-white/10 bg-[var(--ds-card)] [animation-delay:.15s]">
      <svg viewBox="0 0 40 24" className="absolute inset-x-[10%] top-[25%] w-[80%]" aria-hidden="true">
        <path d="M5,20 A15,15 0 0 1 35,20" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="4" strokeLinecap="round" />
        <path className="ds-line" d="M5,20 A15,15 0 0 1 30,9" fill="none" stroke={c.accent} strokeWidth="4" strokeLinecap="round" />
      </svg>
    </div>
    <div className="ds-rise absolute right-[4%] bottom-[8%] left-[38%] h-[18%] rounded-[10px] border border-white/10 bg-[var(--ds-card)] [animation-delay:.3s]" />
  </Frame>
)
}

const Keystone: Preview = ({ play }) => (
  <Dashboard play={play} c={{ bg: 'radial-gradient(120% 70% at 60% -10%, #8a3274 0%, #2a0d22 55%, #140610 100%)', panelFrom: '#6B2B5C', panelTo: '#1E0A1B', rail: '#F8EEF4', railBtnFrom: '#B76A92', railBtnTo: '#9C4E78', accent: '#D59AB8', card: 'rgba(24,8,20,.7)', text: '#F8EEF4' }} />
)

const Navy: Preview = ({ play }) => (
  <Dashboard play={play} c={{ bg: 'radial-gradient(120% 70% at 60% -10%, #3a5f9c 0%, #15243f 55%, #0c1526 100%)', panelFrom: '#2A4A7A', panelTo: '#111F3A', rail: '#F3EFE6', railBtnFrom: '#E9CF98', railBtnTo: '#A8823E', accent: '#D4AF6A', card: 'rgba(20,34,56,.72)', text: '#F3F5FA' }} />
)

/**
 * Sticky scroll story: a mini page you can really scroll. The panel sticks while you scroll,
 * each icon flies in at its own point and then stays put. Play scrolls it for you, down and back up.
 */
const STEPS: { icon: LucideIcon; title: string }[] = [
  { icon: Rocket, title: 'Sign up' },
  { icon: GraduationCap, title: 'Learn' },
  { icon: ShieldCheck, title: 'Get certified' },
  { icon: ChartColumn, title: 'Grow' },
]
const Sticky: Preview = ({ play }) => {
  const box = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(0)
  const onScroll = () => {
    const el = box.current
    if (el) setProgress(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))
  }
  // While playing, scroll the mini page down slowly, pause, then back to the top, and repeat.
  useEffect(() => {
    const el = box.current
    if (!play || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const start = performance.now()
    const loop = (now: number) => {
      const t = ((now - start) / 7000) % 1 // 7-second cycle
      const p = t < 0.6 ? t / 0.6 : t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2
      el.scrollTop = p * (el.scrollHeight - el.clientHeight)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [play])

  const shown = Math.min(STEPS.length, Math.floor(progress * (STEPS.length + 0.6)))
  return (
    <div className="ds-frame relative aspect-[16/10] w-full overflow-hidden" style={{ background: '#0B1220' }}>
      <div ref={box} onScroll={onScroll} className="nav-scroll absolute inset-0 overflow-y-auto" aria-label="Sticky scroll example: scroll inside this box">
        <div className="relative" style={{ height: '320%' }}>
          {/* the pinned panel */}
          <div className="sticky top-0 p-[6%]" style={{ height: 'calc(100% / 3.2)' }}>
            <p className="text-[clamp(12px,2.6vw,24px)] leading-none text-[#F1F5F9]" style={{ fontFamily: 'var(--font-display)' }}>
              {shown === 0 ? 'Scroll to begin' : STEPS[Math.max(0, shown - 1)].title}
            </p>
            <div className="mt-[6%] grid grid-cols-4 gap-[4%]">
              {STEPS.map((st, i) => {
                const on = i < shown
                const last = i === STEPS.length - 1
                return (
                  <div key={st.title} className="flex flex-col items-center gap-1.5 transition-all duration-500 ease-out"
                    style={{ opacity: on ? 1 : 0.12, transform: on ? 'none' : 'translateY(24%)' }}>
                    <span className="grid aspect-square w-full place-items-center rounded-[14px] border"
                      style={{ background: '#121B2E', borderColor: on ? (last ? '#E4C06E' : '#7DD3FC') : 'rgba(255,255,255,.08)', color: last ? '#E4C06E' : '#7DD3FC' }}>
                      <st.icon className="size-[45%]" strokeWidth={1.6} aria-hidden="true" />
                    </span>
                    <span className="text-[clamp(7px,1.1vw,11px)] text-[#94A3B8]">{st.title}</span>
                  </div>
                )
              })}
            </div>
            {/* progress line */}
            <div className="absolute right-[6%] bottom-[8%] left-[6%] h-[3px] rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#7DD3FC]" style={{ width: `${Math.min(100, progress * 100)}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const Liquid: Preview = ({ play }) => (
  <Frame play={play} style={{ background: 'linear-gradient(135deg, #1B3A8A 0%, #3b2a8f 45%, #FF7A59 100%)' }}>
    <span className="ds-blob-a absolute top-[8%] left-[6%] size-[38%] rounded-full bg-[#FF7A59]" />
    <span className="ds-blob-b absolute right-[4%] bottom-[-10%] size-[46%] rounded-full bg-[#B59CFF]" />
    <span className="absolute top-[40%] left-[38%] size-[22%] rounded-full bg-[#3BD0FF]" />
    {/* thick clear glass panel */}
    <div className="ds-float absolute top-[16%] left-[18%] h-[58%] w-[64%] overflow-hidden rounded-[22px] border border-white/40 bg-white/15 shadow-[inset_1px_1px_0_rgba(255,255,255,.7),inset_-1px_-1px_0_rgba(0,0,0,.15),0_20px_40px_rgba(11,16,32,.35)] backdrop-blur-xl backdrop-saturate-[1.8]">
      <span className="ds-sheen absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
      <p className="absolute top-[14%] left-[8%] text-[clamp(11px,2.4vw,20px)] font-semibold tracking-tight text-white">Now playing</p>
      <span className="absolute top-[40%] left-[8%] h-[8%] w-[55%] rounded-full bg-white/70" />
      <span className="absolute top-[56%] left-[8%] h-[6%] w-[35%] rounded-full bg-white/40" />
      <div className="absolute right-[8%] bottom-[12%] left-[8%] flex gap-[4%]">
        {[0, 1, 2].map((i) => <span key={i} className="h-6 flex-1 rounded-full border border-white/50 bg-white/20" />)}
      </div>
    </div>
  </Frame>
)

const Beam: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#07080C', backgroundImage: 'radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px), radial-gradient(60% 50% at 50% 0%, rgba(124,131,255,.22), transparent 70%)', backgroundSize: '14px 14px, 100% 100%' }}>
    <p className="absolute top-[9%] left-[8%] bg-gradient-to-b from-white to-[#8b8f9c] bg-clip-text text-[clamp(12px,2.6vw,22px)] font-semibold tracking-tight text-transparent">Ship faster.</p>
    {/* hero card with a beam of light running round its border */}
    <div className="absolute top-[30%] left-[8%] h-[52%] w-[50%] overflow-hidden rounded-[12px] p-px">
      <span className="ds-beam absolute top-1/2 left-1/2 aspect-square w-[220%] -translate-x-1/2 -translate-y-1/2" style={{ background: 'conic-gradient(from 0deg, transparent 0 70%, #7C83FF 82%, #5EEAD4 92%, transparent 100%)' }} />
      <div className="relative h-full w-full rounded-[11px] bg-[#0E1016] p-[8%]">
        <p className="font-mono text-[clamp(10px,2.2vw,20px)] text-[#EDEEF2]">99.98%</p>
        <p className="mt-1 text-[clamp(7px,1.1vw,11px)] text-[#8b8f9c]">Uptime this month</p>
      </div>
    </div>
    {[0, 1].map((i) => (
      <div key={i} className="ds-rise absolute right-[8%] h-[24%] w-[30%] rounded-[12px] border border-[#23262F] bg-[#0E1016]" style={{ top: `${30 + i * 28}%`, animationDelay: `${i * 0.2}s` }}>
        <span className="absolute top-[30%] left-[10%] h-[14%] w-1/2 rounded bg-[#23262F]" />
        <span className="absolute top-[58%] left-[10%] h-[14%] w-1/3 rounded bg-[#7C83FF]/60" />
      </div>
    ))}
  </Frame>
)

const Aurora: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#0B1026' }}>
    <span className="ds-blob-a absolute -top-[20%] -left-[10%] size-[60%] rounded-full bg-[#7C5CFF] opacity-70 blur-2xl" />
    <span className="ds-blob-b absolute top-[20%] right-[-10%] size-[55%] rounded-full bg-[#22D3EE] opacity-60 blur-2xl" />
    <span className="ds-blob-c absolute bottom-[-25%] left-[30%] size-[50%] rounded-full bg-[#FB7185] opacity-60 blur-2xl" />
    <div className="absolute inset-0 grid place-items-center">
      <div className="text-center">
        <p className="text-[clamp(12px,3vw,26px)] font-bold tracking-tight text-white">Launch something big</p>
        <div className="mt-[6%] flex justify-center gap-2">
          <span className="h-5 w-16 rounded-full bg-white" />
          <span className="h-5 w-16 rounded-full border border-white/50" />
        </div>
      </div>
    </div>
  </Frame>
)

const Bento: Preview = ({ play }) => {
  const tiles = [
    { c: 'col-span-2 row-span-2 bg-[#1F1F1F]', t: 'text-white' },
    { c: 'bg-[#C9D6B8]' }, { c: 'bg-[#EAD7B7]' },
    { c: 'col-span-2 bg-[#F28B66]' }, { c: 'bg-white' }, { c: 'col-span-1 bg-[#C9D6B8]' }, { c: 'col-span-2 bg-[#EAD7B7]' },
  ]
  return (
    <Frame play={play} style={{ background: '#F4F4F0' }}>
      <div className="absolute inset-[6%] grid grid-cols-4 grid-rows-3 gap-[3%]">
        {tiles.map((t, i) => (
          <span key={i} className={`ds-pop rounded-[12px] ${t.c}`} style={{ animationDelay: `${i * 0.08}s` }}>
            {i === 0 && <span className="m-[10%] block text-[clamp(12px,3vw,28px)] font-bold text-white">42%</span>}
          </span>
        ))}
      </div>
    </Frame>
  )
}

const Luxury: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#0C0C0C' }}>
    <div className="absolute inset-[8%] border border-[#C9A45C]/50" />
    <div className="absolute inset-0 grid place-items-center text-center">
      <div>
        <p className="text-[clamp(7px,1.2vw,11px)] tracking-[0.4em] text-[#8A8A8A]">EST. 2026</p>
        <p className="ds-fade mt-1 text-[clamp(14px,3.6vw,32px)] text-[#EDE3CF] italic" style={{ fontFamily: 'Georgia, serif' }}>The Grand</p>
        <span className="ds-rule mx-auto mt-2 block h-px w-[60%] bg-[#C9A45C]" />
      </div>
    </div>
  </Frame>
)

/** Preview per style key (see src/lib/designStyles.ts). */
export const PREVIEWS: Record<string, Preview> = {
  navy: Navy,
  keystone: Keystone,
  sticky: Sticky,
  liquid: Liquid,
  beam: Beam,
  aurora: Aurora,
  bento: Bento,
  luxury: Luxury,
}
