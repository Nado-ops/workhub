// Text to speech for the IVR prompts tool (Tools → IVR voice prompts).
//
// How it works, in plain words:
//  1. "Piper" is a free, open-source voice. It runs inside the browser, so there is no account and no bill.
//  2. Two small helper programs load from the jsDelivr CDN (through Work Hub, see below) (pinned versions, so they never change under us):
//       - onnxruntime-web: runs the voice model
//       - piper_phonemize: turns words into speech sounds ("phonemes") the model understands
//  3. The voice model itself (about 60 MB) downloads from Hugging Face (through Work Hub) the first time a voice is used.
//     It is kept in the browser's cache, so the next time it starts straight away.
//  4. We then make the audio phone-ready: resample (usually to 8 kHz), even out the loudness,
//     add a bit of silence, and write a WAV file (16-bit PCM, A-law or µ-law).
//
// Nothing here talks to Supabase, and the typed text never leaves the computer.

// All files come through Work Hub's own Worker (worker/tts.ts), which fetches them from jsDelivr and
// Hugging Face. Going direct failed on some networks with "Failed to fetch".
const JSD = '/api/tts/jsd/' // = https://cdn.jsdelivr.net/npm/
const ORT_JS = JSD + 'onnxruntime-web@1.18.0/dist/ort.wasm.min.js'
const ORT_WASM_DIR = JSD + 'onnxruntime-web@1.18.0/dist/'
const PHON_BASE = JSD + '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize'
const VOICE_BASE = '/api/tts/hf' // = https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0
const CACHE_NAME = 'workhub-tts-v2' // new name: don't reuse anything saved from the old addresses

export interface Voice {
  id: string
  label: string
  path: string // folder + file name on Hugging Face, without ".onnx"
}

/** British English voices that sound good on a phone line. */
export const VOICES: Voice[] = [
  { id: 'cori', label: 'Cori — British English, female', path: 'en/en_GB/cori/medium/en_GB-cori-medium' },
  { id: 'alan', label: 'Alan — British English, male', path: 'en/en_GB/alan/medium/en_GB-alan-medium' },
  { id: 'jenny', label: 'Jenny — British English, female (softer)', path: 'en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium' },
  { id: 'southern', label: 'Southern English, female (smaller download)', path: 'en/en_GB/southern_english_female/low/en_GB-southern_english_female-low' },
]

export type Encoding = 'pcm' | 'alaw' | 'ulaw'

export interface PhoneSettings {
  voice: string
  speed: number // 0.8–1.3, 1 = normal
  sampleRate: 8000 | 16000
  encoding: Encoding
  padMs: number // silence before and after
  loudness: number // 0.5–1, peak level
}

export const DEFAULT_SETTINGS: PhoneSettings = { voice: 'cori', speed: 0.95, sampleRate: 8000, encoding: 'pcm', padMs: 300, loudness: 0.85 }

export const ENCODING_TEXT: Record<Encoding, string> = { pcm: '16-bit PCM', alaw: 'G.711 A-law', ulaw: 'G.711 µ-law' }

export interface Progress {
  text: string
  fraction?: number // 0–1 when we know how far along we are
}

// ---------- Minimal types for the two CDN scripts (they add globals to window) ----------

interface OrtTensor { data: Float32Array }
interface OrtSession { run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensor>> }
interface Ort {
  env: { wasm: { numThreads: number; proxy: boolean; wasmPaths: string } }
  Tensor: new (type: string, data: BigInt64Array | Float32Array, dims: number[]) => unknown
  InferenceSession: { create(model: Uint8Array, opts: { executionProviders: string[] }): Promise<OrtSession> }
}
interface PhonemizeModule { callMain(args: string[]): void }
type CreatePhonemize = (opts: Record<string, unknown>) => Promise<PhonemizeModule>

declare global {
  interface Window {
    ort?: Ort
    createPiperPhonemize?: CreatePhonemize
  }
}

interface VoiceConfig {
  audio: { sample_rate: number }
  espeak: { voice: string }
  inference: { noise_scale: number; length_scale: number; noise_w: number }
  num_speakers?: number
}

interface LoadedVoice { session: OrtSession; config: VoiceConfig }

// ---------- Loading ----------

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve()
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Could not load the speech engine. Check your internet connection.'))
    document.head.appendChild(s)
  })
}

/** Download a file, using the browser cache when we already have it. Reports progress for big files. */
async function getBytes(url: string, onBytes?: (got: number, total: number) => void): Promise<Uint8Array> {
  let cache: Cache | null = null
  try {
    cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) return new Uint8Array(await hit.arrayBuffer())
  } catch {
    cache = null // private window or cache blocked: just download every time
  }

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed (${res.status}).`)
  const total = Number(res.headers.get('content-length')) || 0
  let bytes: Uint8Array
  if (!res.body || !onBytes) {
    bytes = new Uint8Array(await res.arrayBuffer())
  } else {
    const reader = res.body.getReader()
    const parts: Uint8Array[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      got += value.length
      onBytes(got, total)
    }
    bytes = new Uint8Array(got)
    let at = 0
    for (const p of parts) { bytes.set(p, at); at += p.length }
  }

  try { await cache?.put(url, new Response(bytes.slice())) } catch { /* cache full: fine */ }
  return bytes
}

let engine: Promise<{ ort: Ort; phonData: ArrayBuffer; phonWasm: ArrayBuffer }> | null = null

function loadEngine() {
  engine ??= (async () => {
    await Promise.all([loadScript(ORT_JS), loadScript(PHON_BASE + '.js')])
    const ort = window.ort
    if (!ort || !window.createPiperPhonemize) throw new Error('The speech engine did not start. Reload the page and try again.')
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false
    ort.env.wasm.wasmPaths = ORT_WASM_DIR
    const [data, wasm] = await Promise.all([getBytes(PHON_BASE + '.data'), getBytes(PHON_BASE + '.wasm')])
    return { ort, phonData: data.slice().buffer, phonWasm: wasm.slice().buffer }
  })()
  engine.catch(() => { engine = null }) // let the next try start fresh
  return engine
}

const voices = new Map<string, Promise<LoadedVoice>>()

/** Get a voice ready. The first time it downloads (about 60 MB); after that it comes from the cache. */
export function loadVoice(id: string, onProgress?: (p: Progress) => void): Promise<LoadedVoice> {
  const found = voices.get(id)
  if (found) return found
  const voice = VOICES.find((v) => v.id === id) ?? VOICES[0]
  const job = (async () => {
    onProgress?.({ text: 'Starting the speech engine…' })
    const { ort } = await loadEngine()
    const config = JSON.parse(new TextDecoder().decode(await getBytes(`${VOICE_BASE}/${voice.path}.onnx.json`))) as VoiceConfig
    const model = await getBytes(`${VOICE_BASE}/${voice.path}.onnx`, (got, total) =>
      onProgress?.({ text: `Downloading the voice… ${(got / 1e6).toFixed(0)}${total ? ` of ${(total / 1e6).toFixed(0)}` : ''} MB`, fraction: total ? got / total : undefined }))
    onProgress?.({ text: 'Starting the voice…', fraction: 1 })
    const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
    return { session, config }
  })()
  voices.set(id, job)
  job.catch(() => voices.delete(id))
  return job
}

// ---------- Speech ----------

/** Turn text into the phoneme numbers the voice model reads. */
async function phonemize(text: string, espeakVoice: string): Promise<number[]> {
  const { phonData, phonWasm } = await loadEngine()
  const create = window.createPiperPhonemize as CreatePhonemize
  return new Promise((resolve, reject) => {
    let done = false
    create({
      print: (line: string) => {
        if (done) return
        done = true
        try { resolve((JSON.parse(line) as { phoneme_ids: number[] }).phoneme_ids) } catch (e) { reject(e) }
      },
      printErr: () => {},
      wasmBinary: phonWasm,
      getPreloadedPackage: () => phonData,
      locateFile: (f: string) => (f.endsWith('.wasm') ? PHON_BASE + '.wasm' : f.endsWith('.data') ? PHON_BASE + '.data' : f),
    }).then((m) => {
      m.callMain(['-l', espeakVoice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data'])
      setTimeout(() => { if (!done) reject(new Error('Could not read that text.')) }, 5000)
    }, reject)
  })
}

/** Split long text into sentence groups of about 350 characters, so the model never gets too much at once. */
function chunks(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*\s*/g) ?? []
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if (cur && (cur + s).length > 350) { out.push(cur.trim()); cur = '' }
    cur += s
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** Speak the text with the chosen voice. Returns raw audio at the model's own sample rate. */
async function speak(text: string, s: PhoneSettings, onProgress?: (p: Progress) => void) {
  const { session, config } = await loadVoice(s.voice, onProgress)
  const { ort } = await loadEngine()
  const lengthScale = config.inference.length_scale / s.speed // bigger = slower
  const parts: Float32Array[] = []
  for (const chunk of chunks(text)) {
    const ids = await phonemize(chunk, config.espeak.voice)
    const feeds: Record<string, unknown> = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([config.inference.noise_scale, lengthScale, config.inference.noise_w]), [3]),
    }
    if ((config.num_speakers ?? 1) > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1])
    const out = await session.run(feeds)
    parts.push(out.output.data)
  }
  const audio = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { audio.set(p, at); at += p.length }
  return { audio, rate: config.audio.sample_rate }
}

/** Change the sample rate (for example 22 050 Hz → 8 000 Hz) using the browser's own audio engine. */
async function resample(audio: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (from === to) return audio
  const ctx = new OfflineAudioContext(1, Math.ceil((audio.length * to) / from), to)
  const buf = ctx.createBuffer(1, audio.length, from)
  buf.copyToChannel(new Float32Array(audio), 0)
  const src = ctx.createBufferSource()
  src.buffer = buf
  const lowpass = ctx.createBiquadFilter() // removes hiss that would fold back at the lower rate
  lowpass.type = 'lowpass'
  lowpass.frequency.value = to * 0.45
  src.connect(lowpass)
  lowpass.connect(ctx.destination)
  src.start()
  return (await ctx.startRendering()).getChannelData(0)
}

export interface Clip {
  samples: Float32Array // finished audio, for the waveform picture
  wav: Uint8Array // the file
  seconds: number
  info: string // e.g. "4.2 s · 8 kHz mono · 16-bit PCM · 66 KB"
}

/** Text in, phone-ready WAV out. */
export async function makeClip(text: string, s: PhoneSettings, onProgress?: (p: Progress) => void): Promise<Clip> {
  const spoken = await speak(text, s, onProgress)
  const audio = await resample(spoken.audio, spoken.rate, s.sampleRate)

  // Even out the loudness, add silence at both ends, and fade the edges so there is no click.
  let peak = 0
  for (const x of audio) peak = Math.max(peak, Math.abs(x))
  const gain = peak ? s.loudness / peak : 1
  const pad = Math.round((s.padMs / 1000) * s.sampleRate)
  const samples = new Float32Array(audio.length + pad * 2)
  for (let i = 0; i < audio.length; i++) samples[pad + i] = audio[i] * gain
  const fade = Math.min(Math.round(s.sampleRate * 0.008), audio.length >> 1)
  for (let i = 0; i < fade; i++) {
    samples[pad + i] *= i / fade
    samples[pad + audio.length - 1 - i] *= i / fade
  }

  const wav = encodeWav(samples, s.sampleRate, s.encoding)
  const seconds = samples.length / s.sampleRate
  return { samples, wav, seconds, info: `${seconds.toFixed(1)} s · ${s.sampleRate / 1000} kHz mono · ${ENCODING_TEXT[s.encoding]} · ${Math.round(wav.length / 1024)} KB` }
}

// ---------- WAV files ----------

const A_LAW_END = [0x1f, 0x3f, 0x7f, 0xff, 0x1ff, 0x3ff, 0x7ff, 0xfff]

/** One sample (-1…1) to an 8-bit G.711 A-law byte (the standard used on South African and European phone lines). */
function toALaw(sample: number): number {
  let x = Math.round(sample * 32767) >> 3
  const mask = x >= 0 ? 0xd5 : 0x55
  if (x < 0) x = -x - 1
  let seg = 0
  while (seg < 8 && x > A_LAW_END[seg]) seg++
  if (seg >= 8) return 0x7f ^ mask
  return ((seg << 4) | (seg < 2 ? (x >> 1) & 0x0f : (x >> seg) & 0x0f)) ^ mask
}

/** One sample (-1…1) to an 8-bit G.711 µ-law byte (the American standard). */
function toULaw(sample: number): number {
  let x = Math.round(sample * 32767)
  const sign = x < 0 ? 0x80 : 0
  if (x < 0) x = -x
  x = Math.min(x, 32635) + 0x84
  let exp = 7
  for (let m = 0x4000; (x & m) === 0 && exp > 0; m >>= 1) exp--
  return ~(sign | (exp << 4) | ((x >> (exp + 3)) & 0x0f)) & 0xff
}

/** Build a mono WAV file. A-law and µ-law files need an 18-byte format block and a "fact" block. */
export function encodeWav(samples: Float32Array, rate: number, encoding: Encoding): Uint8Array {
  const pcm = encoding === 'pcm'
  const bytesPer = pcm ? 2 : 1
  const fmtLen = pcm ? 16 : 18
  const factLen = pcm ? 0 : 12
  const dataLen = samples.length * bytesPer
  const size = 12 + 8 + fmtLen + factLen + 8 + dataLen + (dataLen & 1)
  const view = new DataView(new ArrayBuffer(size))
  let o = 0
  const text = (s: string) => { for (const c of s) view.setUint8(o++, c.charCodeAt(0)) }
  const u32 = (v: number) => { view.setUint32(o, v, true); o += 4 }
  const u16 = (v: number) => { view.setUint16(o, v, true); o += 2 }

  text('RIFF'); u32(size - 8); text('WAVE')
  text('fmt '); u32(fmtLen)
  u16(pcm ? 1 : encoding === 'alaw' ? 6 : 7) // 1 = PCM, 6 = A-law, 7 = µ-law
  u16(1) // mono
  u32(rate); u32(rate * bytesPer); u16(bytesPer); u16(bytesPer * 8)
  if (!pcm) { u16(0); text('fact'); u32(4); u32(samples.length) }
  text('data'); u32(dataLen)

  for (const raw of samples) {
    const s = Math.max(-1, Math.min(1, raw))
    if (pcm) { view.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2 }
    else view.setUint8(o++, encoding === 'alaw' ? toALaw(s) : toULaw(s))
  }
  return new Uint8Array(view.buffer)
}

/** "Main menu!" → "Main_menu" — safe for every phone system's file list. */
export function fileName(name: string): string {
  return name.trim().replace(/\.wav$/i, '').replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'prompt'
}
