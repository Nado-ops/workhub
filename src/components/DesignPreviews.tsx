import type { CSSProperties, ReactNode } from 'react'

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

const Keystone: Preview = ({ play }) => (
  <Frame play={play} style={{ background: 'radial-gradient(120% 70% at 60% -10%, #8a3274 0%, #2a0d22 55%, #140610 100%)' }}>
    {[...Array(14)].map((_, i) => (
      <span key={i} className="ds-star absolute size-[2px] rounded-full bg-white" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, animationDelay: `${(i % 5) * 0.6}s` }} />
    ))}
    {/* side panel with rail and the sliding notch */}
    <div className="absolute top-[6%] bottom-[6%] left-[3%] flex w-[30%] overflow-hidden rounded-[14px] border border-white/10">
      <div className="relative flex-1 bg-gradient-to-b from-[#6B2B5C] to-[#1E0A1B] p-[6%]">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="absolute right-[10%] left-[8%] h-[12%] rounded-full bg-white/10" style={{ top: `${18 + i * 18}%` }} />
        ))}
        {/* the white notch: glides from item to item while playing */}
        <span className="ds-notch absolute top-[18%] right-0 left-[8%] h-[12%] rounded-l-full bg-[#F8EEF4]" />
      </div>
      <div className="w-[22%] bg-[#F8EEF4] pt-[10%]">
        <span className="mx-auto block size-[60%] rounded-md bg-gradient-to-b from-[#B76A92] to-[#9C4E78]" />
      </div>
    </div>
    {/* serif title + glass cards */}
    <p className="absolute top-[9%] left-[38%] text-[clamp(10px,2.4vw,20px)] leading-none text-[#F8EEF4]" style={{ fontFamily: 'var(--font-display)' }}>Good afternoon</p>
    <div className="ds-rise absolute top-[24%] left-[38%] h-[44%] w-[37%] rounded-[10px] border border-white/10 bg-[#180814]/70 backdrop-blur">
      <svg viewBox="0 0 100 50" className="absolute inset-x-[6%] bottom-[8%] w-[88%]" aria-hidden="true">
        <path className="ds-line" d="M0,40 C15,38 20,30 35,32 S55,18 70,20 S90,12 100,14" fill="none" stroke="#D59AB8" strokeWidth="2" />
      </svg>
    </div>
    <div className="ds-rise absolute top-[24%] right-[4%] h-[44%] w-[19%] rounded-[10px] border border-white/10 bg-[#180814]/70 [animation-delay:.15s]">
      <svg viewBox="0 0 40 24" className="absolute inset-x-[10%] top-[25%] w-[80%]" aria-hidden="true">
        <path d="M5,20 A15,15 0 0 1 35,20" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="4" strokeLinecap="round" />
        <path className="ds-line" d="M5,20 A15,15 0 0 1 30,9" fill="none" stroke="#D59AB8" strokeWidth="4" strokeLinecap="round" />
      </svg>
    </div>
    <div className="ds-rise absolute right-[4%] bottom-[8%] left-[38%] h-[18%] rounded-[10px] border border-white/10 bg-[#180814]/70 [animation-delay:.3s]" />
  </Frame>
)

const Apple: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#F5F5F7' }}>
    <div className="absolute inset-y-0 left-0 w-[24%] bg-[#ECECEF] p-[3%]">
      {[0, 1, 2, 3].map((i) => <span key={i} className={`mb-[10%] block h-[8%] rounded-md ${i === 1 ? 'bg-white shadow-sm' : 'bg-black/5'}`} />)}
    </div>
    <p className="absolute top-[8%] left-[29%] text-[clamp(10px,2.2vw,18px)] font-semibold text-[#1D1D1F]">Overview</p>
    {[0, 1, 2].map((i) => (
      <div key={i} className="ds-fade absolute top-[26%] h-[30%] w-[21%] rounded-xl border border-[#E5E5EA] bg-white p-[2%]" style={{ left: `${29 + i * 23}%`, animationDelay: `${i * 0.12}s` }}>
        <span className="block h-[18%] w-1/2 rounded bg-[#E5E5EA]" />
        <span className="mt-[18%] block h-[26%] w-2/3 rounded bg-[#1D1D1F]/80" />
      </div>
    ))}
    <div className="ds-fade absolute right-[6%] bottom-[10%] left-[29%] h-[24%] rounded-xl border border-[#E5E5EA] bg-white [animation-delay:.4s]" />
    <span className="absolute top-[7%] right-[6%] h-[9%] w-[15%] rounded-lg bg-[#0071E3]" />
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

const Soft: Preview = ({ play }) => {
  const up = '-6px -6px 14px #FFFFFF, 6px 6px 14px #B8BEC9'
  return (
    <Frame play={play} style={{ background: '#E6E9EF' }}>
      <div className="absolute inset-0 flex items-center justify-center gap-[6%]">
        <span className="ds-press grid size-[22%] place-items-center rounded-full" style={{ boxShadow: up }}>
          <span className="size-1/3 rounded-full bg-[#6C7BFF]" />
        </span>
        <div className="flex w-[34%] flex-col gap-[12%]">
          <span className="h-4 rounded-xl" style={{ boxShadow: 'inset 4px 4px 8px #B8BEC9, inset -4px -4px 8px #FFFFFF' }} />
          <span className="ds-press h-6 rounded-xl [animation-delay:.6s]" style={{ boxShadow: up }} />
          <span className="h-6 rounded-xl" style={{ boxShadow: up }} />
        </div>
      </div>
    </Frame>
  )
}

const Brutal: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#FFF7E6' }}>
    <div className="absolute top-[10%] left-[6%] rounded-lg border-[3px] border-[#111] bg-[#FFD23F] px-3 py-1 text-[clamp(10px,2.6vw,22px)] font-black text-[#111] shadow-[5px_5px_0_#111]">BOLD!</div>
    <div className="absolute top-[42%] left-[6%] h-[42%] w-[42%] rounded-lg border-[3px] border-[#111] bg-[#FF6FB5] shadow-[6px_6px_0_#111]" />
    <div className="ds-jump absolute top-[42%] right-[8%] rounded-lg border-[3px] border-[#111] bg-[#4D96FF] px-4 py-2 text-[clamp(9px,1.8vw,15px)] font-bold text-white shadow-[5px_5px_0_#111]">Click me</div>
    <div className="ds-jump absolute right-[8%] bottom-[14%] rounded-lg border-[3px] border-[#111] bg-white px-4 py-2 text-[clamp(9px,1.8vw,15px)] font-bold text-[#111] shadow-[5px_5px_0_#111] [animation-delay:.5s]">No, me</div>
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

const Clay: Preview = ({ play }) => {
  const clay = (bg: string) => ({ background: bg, boxShadow: 'inset 6px 6px 10px rgba(255,255,255,.6), inset -6px -6px 12px rgba(0,0,0,.12), 10px 14px 24px rgba(59,47,99,.18)' })
  return (
    <Frame play={play} style={{ background: '#EDE7FF' }}>
      <span className="ds-bounce absolute top-[18%] left-[10%] size-[28%] rounded-[36%]" style={clay('#FFB4A2')} />
      <span className="ds-bounce absolute top-[30%] left-[40%] size-[24%] rounded-full [animation-delay:.2s]" style={clay('#A0E7C8')} />
      <span className="ds-bounce absolute top-[14%] right-[10%] h-[30%] w-[22%] rounded-[34%] [animation-delay:.4s]" style={clay('#9ED2FF')} />
      <span className="absolute bottom-[12%] left-1/2 h-[14%] w-[40%] -translate-x-1/2 rounded-full" style={clay('#FFFFFF')} />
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

const Terminal: Preview = ({ play }) => (
  <Frame play={play} style={{ background: '#05080A', backgroundImage: 'repeating-linear-gradient(0deg, rgba(57,255,136,.04) 0 1px, transparent 1px 3px)' }}>
    <div className="absolute inset-[8%] border border-[#1F7A4A] p-[3%] font-mono text-[clamp(8px,1.5vw,13px)] leading-relaxed text-[#39FF88]">
      <p className="ds-type overflow-hidden whitespace-nowrap">&gt; ping core-router … ok</p>
      <p className="ds-type overflow-hidden whitespace-nowrap [animation-delay:.9s]">&gt; vlan 20 voice … up</p>
      <p className="ds-type overflow-hidden whitespace-nowrap text-[#FFB000] [animation-delay:1.8s]">&gt; warn: port 7 flapping</p>
      <span className="ds-cursor inline-block h-[1em] w-[0.6em] translate-y-[2px] bg-[#39FF88]" />
    </div>
  </Frame>
)

/** Preview per style key (see src/lib/designStyles.ts). */
export const PREVIEWS: Record<string, Preview> = {
  keystone: Keystone,
  apple: Apple,
  aurora: Aurora,
  neumorphism: Soft,
  brutal: Brutal,
  bento: Bento,
  clay: Clay,
  luxury: Luxury,
  terminal: Terminal,
}
