import { serviceHeaders } from './users'

interface ConsentEnv {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  WORK_HUB_COMMUNITY_SYNC_SECRET?: string
  WORK_HUB_MADRASAH_FORM_KEY?: string
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const json = (status: number, ok: boolean) => new Response(JSON.stringify({ok}), {
  status, headers: {'Content-Type':'application/json','Cache-Control':'no-store'}
})

/** No browser CORS or public form-key authentication. HMAC is required. */
export async function handleCommunityConsent(request: Request, env: ConsentEnv): Promise<Response> {
  if (request.method !== 'POST') return json(405,false)
  const secret=env.WORK_HUB_COMMUNITY_SYNC_SECRET ?? ''
  const formKey=env.WORK_HUB_MADRASAH_FORM_KEY ?? ''
  if (secret.length<32 || !uuid.test(formKey) || !env.SUPABASE_SERVICE_ROLE_KEY) return json(503,false)
  if (Number(request.headers.get('Content-Length') || 0)>8192) return json(413,false)
  const signature=request.headers.get('X-Community-Signature') ?? ''
  if (!/^[a-f0-9]{64}$/i.test(signature)) return json(401,false)
  const raw=await request.text()
  const bytes=new TextEncoder().encode(raw)
  if (bytes.length>8192) return json(413,false)
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const sig=Uint8Array.from(signature.match(/../g)!,x=>parseInt(x,16))
  if (!await crypto.subtle.verify('HMAC',key,sig,bytes)) return json(401,false)
  let body: Record<string,unknown>
  try { body=JSON.parse(raw) } catch { return json(400,false) }
  if (!body || !uuid.test(String(body.contact_id ?? '')) || typeof body.opt_in!=='boolean' ||
      typeof body.event_at!=='string' || !Number.isFinite(Date.parse(body.event_at)) ||
      body.consent_version!=='2026-12-20-v1') return json(400,false)
  if (body.opt_in && (body.verified_adult!==true || typeof body.email!=='string' ||
      body.email.length>200 || typeof body.name!=='string' || body.name.trim().length<2 ||
      body.name.length>120)) return json(400,false)
  const r=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/intake_community_consent',{
    method:'POST',
    headers:serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
    body:JSON.stringify({
      p_key:formKey,p_contact:body.contact_id,p_opt_in:body.opt_in,p_event_at:body.event_at,
      p_version:body.consent_version,p_email:body.opt_in?body.email:null,p_name:body.opt_in?body.name:null,
      p_source:body.opt_in && typeof body.source==='string'?body.source:null,
      p_campaign:body.opt_in && typeof body.campaign==='string'?body.campaign:null
    })
  })
  if(!r.ok) return json(502,false)
  const result=await r.json().catch(()=>null) as {ok?:boolean}|null
  return result?.ok===true?json(200,true):json(502,false)
}
