-- Structured, source-scoped, verified-adult marketing consent. Enquiries from
-- the existing public /api/leads route never set this permission.
create table public.community_marketing_contacts (
  lead_source_id uuid not null references public.lead_sources(id) on delete restrict,
  external_contact_id uuid not null,
  deal_id uuid references public.deals(id) on delete set null,
  email text,
  full_name text,
  marketing_opt_in boolean not null,
  consent_version text not null,
  event_at timestamptz not null,
  source_tag text,
  campaign text,
  received_at timestamptz not null default now(),
  primary key(lead_source_id,external_contact_id),
  check (not marketing_opt_in or (email is not null and full_name is not null))
);
alter table public.community_marketing_contacts enable row level security;
revoke all on public.community_marketing_contacts from public,anon,authenticated;
grant select on public.community_marketing_contacts to authenticated;
create policy community_marketing_admin_read on public.community_marketing_contacts for select to authenticated using ((select public.is_admin()));

-- Verified server-to-server caller only. Separate secret is checked in Worker;
-- existing form key is an identifier, never enough to grant marketing consent.
create function public.intake_community_consent(
 p_key uuid, p_contact uuid, p_opt_in boolean, p_event_at timestamptz, p_version text,
 p_email text, p_name text, p_source text, p_campaign text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare src public.lead_sources%rowtype; old public.community_marketing_contacts%rowtype; v_deal uuid;
begin
  select * into src from public.lead_sources where form_key=p_key and active;
  if not found or not exists(select 1 from unnest(src.domains) d where public.bare_host(d)='madrasah.nbedu.org') then
    raise exception 'invalid_madrasah_source';
  end if;
  if p_contact is null or p_opt_in is null or p_event_at is null or p_event_at > now()+interval '5 minutes'
    or p_version is distinct from '2026-12-20-v1' then raise exception 'invalid_consent_event'; end if;
  if p_opt_in and (p_email is null or length(p_email)>200 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_name is null or length(trim(p_name)) not between 2 and 120) then raise exception 'invalid_adult_contact'; end if;
  perform pg_advisory_xact_lock(hashtextextended(src.id::text||':'||p_contact::text,0));
  select * into old from public.community_marketing_contacts where lead_source_id=src.id and external_contact_id=p_contact;
  if found and old.event_at >= p_event_at then return jsonb_build_object('ok',true,'stale_or_duplicate',true); end if;
  v_deal:=old.deal_id;
  if p_opt_in and v_deal is null then
    v_deal:=(public.intake_lead(p_key,'https://madrasah.nbedu.org',p_name,p_email,'','','Verified adult contact opted in to education product updates','/signup')->>'deal_id')::uuid;
    if v_deal is null then raise exception 'crm_intake_failed'; end if;
  end if;
  if p_opt_in and v_deal is not null and old.deal_id is not null and old.email is distinct from lower(trim(p_email)) then
    -- Never overwrite an unrelated pre-existing enquiry contact. A new verified
    -- address is recorded in the consent register, not automatically on a deal.
    null;
  end if;
  if not p_opt_in and old.marketing_opt_in is true and v_deal is not null then
    insert into public.deal_activities(deal_id,kind,summary,user_id)
      values(v_deal,'email','Smart Madrasah marketing permission withdrawn. Do not send marketing.',null);
  end if;
  insert into public.community_marketing_contacts(lead_source_id,external_contact_id,deal_id,email,full_name,marketing_opt_in,consent_version,event_at,source_tag,campaign)
    values(src.id,p_contact,v_deal,case when p_opt_in then lower(trim(p_email)) else null end,
      case when p_opt_in then trim(p_name) else null end,p_opt_in,p_version,p_event_at,
      case when p_opt_in and p_source ~ '^[a-zA-Z0-9_-]{1,60}$' then p_source else null end,
      case when p_opt_in and p_campaign ~ '^[a-zA-Z0-9_-]{1,100}$' then p_campaign else null end)
    on conflict(lead_source_id,external_contact_id) do update set deal_id=excluded.deal_id,email=excluded.email,full_name=excluded.full_name,
      marketing_opt_in=excluded.marketing_opt_in,consent_version=excluded.consent_version,event_at=excluded.event_at,
      source_tag=excluded.source_tag,campaign=excluded.campaign,received_at=now();
  return jsonb_build_object('ok',true);
end
$$;
revoke all on function public.intake_community_consent(uuid,uuid,boolean,timestamptz,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.intake_community_consent(uuid,uuid,boolean,timestamptz,text,text,text,text,text) to service_role;
