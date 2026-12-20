import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
let source=await readFile(new URL('../worker/community-consent.ts',import.meta.url),'utf8')
// Stub the existing helper only; no actual HTTP calls or personal data.
source=source.replace("import { serviceHeaders } from './users'","const serviceHeaders=(key:string)=>({'Content-Type':'application/json',apikey:key})")
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const {handleCommunityConsent}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const secret='mock-secret-only-not-production-0123456789'
const env={SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'mock',WORK_HUB_COMMUNITY_SYNC_SECRET:secret,WORK_HUB_MADRASAH_FORM_KEY:'20000000-0000-0000-0000-000000000001'}
const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
const send=async (body,valid=true)=>{const raw=JSON.stringify(body); const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))).toString('hex'); return handleCommunityConsent(new Request('https://example.test/api/community-consent',{method:'POST',headers:{'X-Community-Signature':valid?signature:'0'.repeat(64)},body:raw}),env)}
let calls=0,last
globalThis.fetch=async (_url,opts)=>{calls++;last=JSON.parse(opts.body);return new Response(JSON.stringify({ok:true}),{status:200})}
const event={contact_id:'30000000-0000-0000-0000-000000000001',opt_in:true,event_at:'2026-01-01T00:00:00Z',consent_version:'2026-12-20-v1',verified_adult:true,email:'adult@example.test',name:'Adult Test'}
assert.equal((await send(event,false)).status,401)
assert.equal((await send({...event,verified_adult:false})).status,400)
assert.equal(calls,0)
assert.equal((await send(event)).status,200)
assert.equal(last.p_email,event.email)
assert.equal((await send({...event,opt_in:false,email:'should-not-be-sent@example.test'})).status,200)
assert.equal(last.p_email,null)
assert.equal(last.p_name,null)
assert.equal(calls,2)
console.log('PASS: signed receiver, rejects unsigned/unverified adult events, strips withdrawal PII')
