import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const db = new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role;
create table public.lead_sources(id uuid primary key, form_key uuid, active boolean, domains text[]);
create table public.deals(id uuid primary key default gen_random_uuid());
create table public.deal_activities(deal_id uuid,kind text,summary text,user_id uuid);
create function public.is_admin() returns boolean language sql as 'select false';
create function public.bare_host(text) returns text language sql as 'select $1';
create function public.intake_lead(uuid,text,text,text,text,text,text,text) returns jsonb language plpgsql as $$ declare v_id uuid; begin insert into public.deals default values returning id into v_id; return jsonb_build_object('deal_id',v_id); end $$;
insert into public.lead_sources values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',true,array['madrasah.nbedu.org']),('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',true,array['client.example']);
`)
await db.exec(await readFile(new URL('../supabase/migrations/030_community_contact_consent.sql', import.meta.url),'utf8'))
const source='20000000-0000-0000-0000-000000000001'
const contact='30000000-0000-0000-0000-000000000001'
const event = (key,opt,at)=>db.query("select public.intake_community_consent($1,$2,$3,$4,'2026-12-20-v1','adult@example.test','Adult Test','tiktok','launch') as result",[key,contact,opt,at])
await db.exec('set role authenticated')
await assert.rejects(event(source,true,'2026-01-01'),/permission denied/)
await db.exec('reset role')
await assert.rejects(event('20000000-0000-0000-0000-000000000002',true,'2026-01-01'),/invalid_madrasah_source/)
await db.exec('set role service_role')
await event(source,true,'2026-01-01')
await event(source,true,'2026-01-01')
await event(source,false,'2026-01-02')
await event(source,true,'2026-01-01')
await db.exec('reset role')
const {rows} = await db.query('select marketing_opt_in,email,full_name from public.community_marketing_contacts')
assert.deepEqual(rows,[{marketing_opt_in:false,email:null,full_name:null}])
assert.equal((await db.query('select count(*)::int as n from public.deals')).rows[0].n,1)
assert.equal((await db.query('select count(*)::int as n from public.deal_activities')).rows[0].n,1)
await db.exec('set role authenticated')
assert.equal((await db.query('select * from public.community_marketing_contacts')).rows.length,0)
await db.close()
console.log('PASS: protected intake, source separation, duplicate/stale events, withdrawal, RLS')
