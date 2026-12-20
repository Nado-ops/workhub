import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { zipSync } from 'fflate'
import { DEFAULT_SETTINGS, ENCODING_TEXT, VOICES, fileName, loadVoice, makeClip, type Clip, type Encoding, type PhoneSettings, type Progress } from '../../../lib/tts'
import { ArrowLeft } from 'lucide-react'

/** A finished recording plus a play link for the audio player. */
type Made = Clip & { url: string }

interface Prompt {
  id: string
  name: string
  text: string
}

// Prompts and settings are kept in this browser only (handy, not shared). Nothing is saved to Supabase.
const PROMPTS_KEY = 'wh-ivr-prompts'
const SETTINGS_KEY = 'wh-ivr-settings'

const EXAMPLES: Prompt[] = [
  { id: 'welcome', name: 'welcome', text: 'Thank you for calling. Your call is important to us, please stay on the line.' },
  { id: 'main_menu', name: 'main_menu', text: 'For sales, press 1. For accounts, press 2. For technical support, press 3. To speak to the operator, press 0.' },
  { id: 'after_hours', name: 'after_hours', text: 'Our offices are now closed. Our business hours are Monday to Friday, from 8 a.m. to 5 p.m. Please leave a message after the tone.' },
  { id: 'hold', name: 'hold', text: 'All our consultants are busy at the moment. Please hold, and we will be with you shortly.' },
]

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private window: fine */ }
}

/** Hand a file to the browser's normal download. */
function download(name: string, data: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([data.slice()], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** IVR voice prompts: type the words, hear them, download WAV files for the PABX. */
export default function IvrPrompts() {
  const [prompts, setPrompts] = useState<Prompt[]>(() => {
    const saved = readStored<Prompt[]>(PROMPTS_KEY, [])
    return saved.length ? saved : EXAMPLES
  })
  const [settings, setSettings] = useState<PhoneSettings>(() => ({ ...DEFAULT_SETTINGS, ...readStored<Partial<PhoneSettings>>(SETTINGS_KEY, {}) }))
  const [clips, setClips] = useState<Record<string, Made>>({}) // finished audio per prompt id
  const [busy, setBusy] = useState<string | null>(null) // prompt id being made, or 'all'
  const [progress, setProgress] = useState<Progress | null>(null)
  const [readyVoice, setReadyVoice] = useState<string | null>(null) // which voice has finished loading
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { store(PROMPTS_KEY, prompts.map(({ id, name, text }) => ({ id, name, text }))) }, [prompts])
  useEffect(() => { store(SETTINGS_KEY, settings) }, [settings])

  // Get the chosen voice ready as soon as the page opens (or the voice changes).
  useEffect(() => {
    let live = true
    loadVoice(settings.voice, (p) => live && setProgress(p))
      .then(() => { if (live) { setReadyVoice(settings.voice); setProgress(null) } })
      .catch((e: Error) => { if (live) { setError(e.message); setProgress(null) } })
    return () => { live = false }
  }, [settings.voice])

  const ready = readyVoice === settings.voice

  // Any setting change makes the old recordings out of date.
  function change<K extends keyof PhoneSettings>(key: K, value: PhoneSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }))
    setClips({})
    setError(null)
  }

  function editPrompt(id: string, patch: Partial<Prompt>) {
    setPrompts((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)))
    if (patch.text !== undefined) setClips(({ [id]: _old, ...rest }) => rest)
  }

  function addPrompt() {
    const id = crypto.randomUUID()
    setPrompts((list) => [...list, { id, name: `prompt_${list.length + 1}`, text: '' }])
    setTimeout(() => document.getElementById(`ivr-text-${id}`)?.focus(), 0)
  }

  function removePrompt(id: string) {
    setPrompts((list) => list.filter((p) => p.id !== id))
    setClips(({ [id]: _old, ...rest }) => rest)
  }

  async function make(p: Prompt): Promise<Made | null> {
    if (!p.text.trim()) { setError(`“${p.name}” has no words yet.`); return null }
    const clip = await makeClip(p.text, settings, setProgress)
    const made = { ...clip, url: URL.createObjectURL(new Blob([clip.wav.slice()], { type: 'audio/wav' })) }
    setClips((c) => ({ ...c, [p.id]: made }))
    return made
  }

  async function makeOne(p: Prompt) {
    setBusy(p.id); setError(null)
    try {
      const clip = await make(p)
      if (clip) new Audio(clip.url).play().catch(() => {})
    } catch (e) {
      setError('Could not make that recording. ' + (e as Error).message)
    }
    setBusy(null); setProgress(null)
  }

  /** Make every prompt that isn't made yet, then download them all in one zip. */
  async function makeAll() {
    setBusy('all'); setError(null)
    try {
      const files: Record<string, Uint8Array> = {}
      const todo = prompts.filter((p) => p.text.trim())
      for (const [i, p] of todo.entries()) {
        setProgress({ text: `Making ${i + 1} of ${todo.length}…`, fraction: i / todo.length })
        const clip = clips[p.id] ?? (await make(p))
        if (!clip) continue
        let name = fileName(p.name)
        for (let n = 2; files[name + '.wav']; n++) name = `${fileName(p.name)}_${n}` // no duplicate names
        files[name + '.wav'] = clip.wav
      }
      if (Object.keys(files).length) download('ivr_prompts.zip', zipSync(files, { level: 0 }), 'application/zip')
    } catch (e) {
      setError('Could not make the recordings. ' + (e as Error).message)
    }
    setBusy(null); setProgress(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <Link to="/app/tools" className="inline-flex items-center gap-1.5 text-sm text-accent-text"><ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />Tools</Link>
          <h1 className="mt-1 text-2xl font-semibold">IVR voice prompts</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Type each phone menu message, listen, and download phone-ready WAV files for the PABX. The voice runs on this
            computer, so it's free and the words never leave your browser.
          </p>
        </div>
        <button className="btn-primary" onClick={makeAll} disabled={busy !== null || !ready}>
          {busy === 'all' ? 'Making…' : 'Make all and download (.zip)'}
        </button>
      </div>

      <Status ready={ready} progress={progress} error={error} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-3">
          {prompts.map((p, i) => (
            <div key={p.id} className="card flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent-text">{i + 1}</span>
                <label className="sr-only" htmlFor={`ivr-name-${p.id}`}>File name</label>
                <div className="flex min-w-0 flex-1 items-center">
                  <input id={`ivr-name-${p.id}`} className="input font-medium" value={p.name} onChange={(e) => editPrompt(p.id, { name: e.target.value })} />
                  <span className="ml-2 text-sm text-muted">.wav</span>
                </div>
                <button className="btn-ghost" onClick={() => removePrompt(p.id)} aria-label={`Remove prompt ${i + 1}`}>Remove</button>
              </div>
              <label className="sr-only" htmlFor={`ivr-text-${p.id}`}>What the caller hears</label>
              <textarea
                id={`ivr-text-${p.id}`}
                className="input min-h-20"
                placeholder="What the caller hears, e.g. “For accounts, press 2.”"
                value={p.text}
                onChange={(e) => editPrompt(p.id, { text: e.target.value })}
              />
              {clips[p.id] && <Wave samples={clips[p.id].samples} />}
              {clips[p.id] && <audio controls className="w-full" src={clips[p.id].url} />}
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-primary" onClick={() => makeOne(p)} disabled={busy !== null || !ready}>
                  {busy === p.id ? 'Making…' : clips[p.id] ? 'Make again' : 'Make and play'}
                </button>
                <button className="btn-ghost" disabled={!clips[p.id]} onClick={() => clips[p.id] && download(fileName(p.name) + '.wav', clips[p.id].wav, 'audio/wav')}>
                  Download WAV
                </button>
                {clips[p.id] && <span className="text-xs text-muted">{clips[p.id].info}</span>}
              </div>
            </div>
          ))}
          <button className="btn-ghost self-start" onClick={addPrompt}>+ Add prompt</button>
        </div>

        <aside className="card flex flex-col gap-4 p-4 lg:sticky lg:top-4">
          <h2 className="font-semibold">Phone settings</h2>
          <div>
            <label className="label" htmlFor="ivr-voice">Voice</label>
            <select id="ivr-voice" className="input" value={settings.voice} onChange={(e) => change('voice', e.target.value)}>
              {VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </div>
          <Slider id="ivr-speed" label="Speed" min={0.8} max={1.3} step={0.05} value={settings.speed} show={`${settings.speed.toFixed(2)}×`} onChange={(v) => change('speed', v)} />
          <div>
            <label className="label" htmlFor="ivr-rate">Sample rate</label>
            <select id="ivr-rate" className="input" value={settings.sampleRate} onChange={(e) => change('sampleRate', Number(e.target.value) as 8000 | 16000)}>
              <option value={8000}>8 kHz (most phone systems)</option>
              <option value={16000}>16 kHz (HD voice)</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ivr-enc">Encoding</label>
            <select id="ivr-enc" className="input" value={settings.encoding} onChange={(e) => change('encoding', e.target.value as Encoding)}>
              {(Object.keys(ENCODING_TEXT) as Encoding[]).map((k) => <option key={k} value={k}>{ENCODING_TEXT[k]}</option>)}
            </select>
          </div>
          <Slider id="ivr-pad" label="Silence before and after" min={0} max={1500} step={100} value={settings.padMs} show={`${settings.padMs} ms`} onChange={(v) => change('padMs', v)} />
          <Slider id="ivr-vol" label="Loudness" min={0.5} max={1} step={0.05} value={settings.loudness} show={`${Math.round(settings.loudness * 100)}%`} onChange={(v) => change('loudness', v)} />
          <p className="text-xs text-muted">
            Always mono. Not sure? Use 8 kHz 16-bit PCM. If the PABX asks for G.711, South African systems usually want A-law.
          </p>
        </aside>
      </div>
    </div>
  )
}

function Status({ ready, progress, error }: { ready: boolean; progress: Progress | null; error: string | null }) {
  if (error) return <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
  if (progress)
    return (
      <div role="status" className="card flex flex-wrap items-center gap-3 px-4 py-3 text-sm text-soft">
        <span>{progress.text}</span>
        {progress.fraction !== undefined && (
          <span className="h-1.5 min-w-40 flex-1 overflow-hidden rounded-full bg-raised">
            <span className="block h-full bg-accent" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
          </span>
        )}
      </div>
    )
  if (ready) return <p role="status" className="text-sm text-success">Voice ready.</p>
  return null
}

function Slider({ id, label, min, max, step, value, show, onChange }: {
  id: string; label: string; min: number; max: number; step: number; value: number; show: string; onChange: (v: number) => void
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-3">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-accent" />
        <output htmlFor={id} className="w-16 text-right text-sm font-medium">{show}</output>
      </div>
    </div>
  )
}

/** A small picture of the recording, so you can see the silence and the speech at a glance. */
function Wave({ samples }: { samples: Float32Array }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1
      canvas.width = w * dpr
      canvas.height = h * dpr
      const g = canvas.getContext('2d')
      if (!g) return
      g.scale(dpr, dpr)
      g.fillStyle = getComputedStyle(canvas).color // the accent colour from the class below
      const step = samples.length / w
      for (let x = 0; x < w; x++) {
        let peak = 0
        for (let i = Math.floor(x * step); i < Math.floor((x + 1) * step); i++) peak = Math.max(peak, Math.abs(samples[i]))
        const bar = Math.max(1, peak * (h - 6))
        g.fillRect(x, (h - bar) / 2, 1, bar)
      }
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [samples])
  return <canvas ref={ref} aria-hidden="true" className="block h-11 w-full rounded-lg bg-raised text-accent" />
}
