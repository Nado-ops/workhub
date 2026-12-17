// Download helper for the IVR voice prompts tool (src/lib/tts.ts).
//
// Why this exists: the voice files live on jsDelivr and Hugging Face. Some networks and
// browsers block those sites (or Hugging Face's download redirect), and the browser then
// only says "Failed to fetch". So the browser asks Work Hub instead, at
//   /api/tts/jsd/<file>   → https://cdn.jsdelivr.net/npm/<file>
//   /api/tts/hf/<file>    → https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/<file>
// and this Worker fetches the file and passes it on.
//
// Safety: this is NOT an open proxy. Only the exact, pinned packages and the Piper voice
// files below are allowed; anything else gets 404. They are public, open-source files.

const JSD_ALLOWED = [
  /^onnxruntime-web@1\.18\.0\/dist\/[\w.-]+$/,
  /^@diffusionstudio\/piper-wasm@1\.0\.0\/build\/piper_phonemize\.(js|data|wasm)$/,
]
// e.g. en/en_GB/cori/medium/en_GB-cori-medium.onnx (or .onnx.json)
const HF_ALLOWED = /^[a-z]{2}\/[a-z]{2}_[A-Z]{2}\/[\w-]+\/(x_low|low|medium|high)\/[\w-]+\.onnx(\.json)?$/

/** Answer GET /api/tts/... ; returns null when the address isn't one of ours. */
export async function handleTts(request: Request, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith('/api/tts/')) return null
  let upstream: string | null = null
  const jsd = url.pathname.match(/^\/api\/tts\/jsd\/(.+)$/)
  const hf = url.pathname.match(/^\/api\/tts\/hf\/(.+)$/)
  if (jsd && JSD_ALLOWED.some((rule) => rule.test(jsd[1]))) upstream = `https://cdn.jsdelivr.net/npm/${jsd[1]}`
  if (hf && HF_ALLOWED.test(hf[1])) upstream = `https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/${hf[1]}`
  if (!upstream) return new Response('Not found', { status: 404 })
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Use GET', { status: 405 })

  // Only Work Hub's own pages may use this (stops other websites from using our bandwidth).
  const site = request.headers.get('Sec-Fetch-Site')
  if (site && site !== 'same-origin') return new Response('Forbidden', { status: 403 })

  // Follow Hugging Face's redirect here on the server, and let Cloudflare keep a copy for a month.
  const res = await fetch(upstream, { redirect: 'follow', cf: { cacheEverything: true, cacheTtl: 60 * 60 * 24 * 30 } })
  if (!res.ok) return new Response(`Download failed (${res.status})`, { status: 502 })

  const headers = new Headers()
  const type = upstream.endsWith('.wasm') ? 'application/wasm'
    : upstream.endsWith('.js') ? 'text/javascript; charset=utf-8'
    : upstream.endsWith('.json') ? 'application/json'
    : 'application/octet-stream'
  headers.set('Content-Type', type)
  const length = res.headers.get('Content-Length')
  if (length) headers.set('Content-Length', length) // lets the page show "x of y MB"
  headers.set('Cache-Control', 'public, max-age=2592000, immutable') // pinned versions never change
  return new Response(res.body, { status: 200, headers })
}
