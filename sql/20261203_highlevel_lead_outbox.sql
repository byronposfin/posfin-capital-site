-- Website lead -> HighLevel outbox. Main project vgflcrfaudrvrdmxjdtl.
-- No historical backfill. A failed queue must not roll back the fact find.
-- Apply this before relying on retries. The app still attempts a live upsert
-- when HIGHLEVEL_PRIVATE_TOKEN is set and this table is not there yet.
--
-- Rollback:
--   drop trigger if exists web_leads_82_enqueue_highlevel on pipeline.web_leads;
--   drop function if exists pipeline.web_lead_enqueue_highlevel();
--   drop function if exists public.highlevel_lead_enqueue(text, text, jsonb);
--   drop function if exists public.highlevel_lead_claim(int);
--   drop function if exists public.highlevel_lead_finish(uuid, uuid, text, text, text, text, int, text);
--   drop function if exists pipeline.highlevel_lead_put(text, text, jsonb);
--   drop table if exists pipeline.highlevel_lead_outbox;

begin;

create table if not exists pipeline.highlevel_lead_outbox (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('web-factfind', 'web-lead', 'web-acquisition')),
  reference text not null check (
    char_length(reference) between 4 and 120
    and reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{3,119}$'
  ),
  idempotency_key text not null,
  state text not null default 'pending' check (state in ('pending', 'sending', 'sent', 'tidy_due', 'tidying', 'tidied', 'exhausted')),
  attempts int not null default 0 check (attempts between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  lease_id uuid,
  lease_until timestamptz,
  contact_id text,
  opportunity_id text,
  provider_id text,
  last_error text,
  payload jsonb not null check (octet_length(payload::text) < 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, reference)
);

create index if not exists highlevel_lead_due
  on pipeline.highlevel_lead_outbox (next_attempt_at, id)
  where state in ('pending', 'tidy_due');

alter table pipeline.highlevel_lead_outbox enable row level security;
alter table pipeline.highlevel_lead_outbox force row level security;
revoke all on pipeline.highlevel_lead_outbox from public, anon, authenticated;
grant select, insert, update on pipeline.highlevel_lead_outbox to service_role;

-- Insert, or refresh the payload while the row is still waiting. A sent row is left alone.
create or replace function pipeline.highlevel_lead_put(p_source text, p_reference text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_source not in ('web-factfind', 'web-lead', 'web-acquisition') then
    raise exception 'bad source';
  end if;
  if p_reference !~ '^[A-Za-z0-9][A-Za-z0-9._-]{3,119}$' then
    raise exception 'bad reference';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) >= 12000 then
    raise exception 'bad payload';
  end if;
  insert into pipeline.highlevel_lead_outbox (source, reference, idempotency_key, payload)
  values (p_source, p_reference, p_source || ':' || p_reference, p_payload)
  on conflict (source, reference) do nothing;
  update pipeline.highlevel_lead_outbox o
     set payload = p_payload, updated_at = now()
   where o.source = p_source and o.reference = p_reference and o.state = 'pending';
end $$;
revoke all on function pipeline.highlevel_lead_put(text, text, jsonb) from public, anon, authenticated;

create or replace function public.highlevel_lead_enqueue(p_source text, p_reference text, p_payload jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pipeline.highlevel_lead_put(p_source, p_reference, p_payload);
  return true;
end $$;
revoke all on function public.highlevel_lead_enqueue(text, text, jsonb) from public, anon, authenticated;

-- Submitted fact finds only. Test rows stay out; the app enqueues an acceptance
-- test itself. Older submitted rows are not copied in.
create or replace function pipeline.web_lead_enqueue_highlevel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_company text;
  v_notes text;
  v_payload jsonb;
begin
  if new.form_stage is distinct from 'submitted' then return null; end if;
  if tg_op = 'UPDATE' and old.form_stage = 'submitted' then return null; end if;
  if new.reference !~ '^(POSFIN-WEB-)[A-Z2-9]{6}$' then return null; end if;
  if coalesce(new.is_test, false) then return null; end if;
  if new.reference ~* '^TEST-' then return null; end if;
  v_name := coalesce(new.full_name, '');
  v_company := coalesce(new.company_name, '');
  v_notes := coalesce(new.answers->>'notes', '');
  if v_name ~* '(^|[^[:alpha:]])TEST([^[:alpha:]]|$)'
     or v_company ~* '(^|[^[:alpha:]])TEST([^[:alpha:]]|$)'
     or v_notes ~* '(^|[^[:alpha:]])TEST([^[:alpha:]]|$)'
  then
    return null;
  end if;
  begin
    v_payload := jsonb_build_object(
      'source', 'web-factfind',
      'product', 'factfind',
      'stage', 'form_submitted',
      'reference', new.reference,
      'acceptance', false,
      'isTest', false,
      'fullName', coalesce(new.full_name, ''),
      'email', coalesce(new.email, ''),
      'phone', coalesce(nullif(btrim(new.phone), ''), nullif(btrim(new.answers->>'phone'), ''), ''),
      'address1', coalesce(new.security_address, new.answers->>'security_address', new.answers->>'property_address', ''),
      'securityPostcode', coalesce(new.security_postcode, new.answers->>'security_postcode', ''),
      'homePostcode', coalesce(new.answers->>'home_postcode', ''),
      'postalCode', coalesce(new.security_postcode, new.answers->>'security_postcode', new.answers->>'home_postcode', ''),
      'companyName', coalesce(new.company_name, new.answers->>'company_name', ''),
      'propertyValue', coalesce(new.property_value::text, new.answers->>'property_value', ''),
      'loanAmount', coalesce(new.loan_amount::text, new.answers->>'loan_amount', ''),
      'purpose', coalesce(new.purpose, new.answers->>'purpose', ''),
      'purposeHeadline', coalesce(new.answers->>'purpose_headline', ''),
      'purposeDetail', coalesce(new.answers->>'purpose_detail', ''),
      'utmSource', coalesce(new.utm_source, ''),
      'utmCampaign', coalesce(new.utm_campaign, ''),
      'adgroup', coalesce(new.utm_content, new.answers->>'utm_content', ''),
      'notes', left(coalesce(new.answers->>'notes', ''), 300)
    );
    perform pipeline.highlevel_lead_put('web-factfind', new.reference, v_payload);
  exception when others then
    raise warning 'highlevel_lead_enqueue_failed';
  end;
  return null;
end $$;
revoke all on function pipeline.web_lead_enqueue_highlevel() from public, anon, authenticated;

drop trigger if exists web_leads_82_enqueue_highlevel on pipeline.web_leads;
create trigger web_leads_82_enqueue_highlevel
  after insert or update on pipeline.web_leads
  for each row execute function pipeline.web_lead_enqueue_highlevel();

-- Upsert is safe to retry, so an expired lease goes back to pending.
create or replace function public.highlevel_lead_claim(p_limit int default 4)
returns table (
  id uuid, source text, reference text, lease_id uuid, attempts int, payload jsonb,
  created_at timestamptz, contact_id text, opportunity_id text, job text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update pipeline.highlevel_lead_outbox o
     set state = case when o.state = 'tidying' then 'tidy_due' else 'pending' end,
         last_error = 'expired_lease', lease_id = null, lease_until = null,
         next_attempt_at = now(), updated_at = now()
   where o.state in ('sending', 'tidying') and o.lease_until < now();

  update pipeline.highlevel_lead_outbox o
     set state = 'exhausted', updated_at = now()
   where o.state in ('pending', 'tidy_due') and o.attempts >= 8;

  return query
  with due as (
    select o.id, o.state as job
      from pipeline.highlevel_lead_outbox o
     where o.state in ('pending', 'tidy_due')
       and o.attempts < 8
       and o.next_attempt_at <= now()
     order by o.created_at, o.id
     for update skip locked
     limit greatest(1, least(coalesce(p_limit, 4), 10))
  )
  update pipeline.highlevel_lead_outbox o
     set state = case when due.job = 'tidy_due' then 'tidying' else 'sending' end,
         attempts = o.attempts + 1,
         lease_id = gen_random_uuid(),
         lease_until = now() + interval '90 seconds',
         updated_at = now()
    from due
   where o.id = due.id
  returning o.id, o.source, o.reference, o.lease_id, o.attempts, o.payload, o.created_at,
            o.contact_id, o.opportunity_id, due.job;
end $$;

create or replace function public.highlevel_lead_finish(
  p_id uuid, p_lease_id uuid, p_result text, p_provider_id text default null,
  p_contact_id text default null, p_opportunity_id text default null,
  p_retry_seconds int default 60, p_error text default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if p_result not in ('sent', 'tidy_scheduled', 'tidied', 'rejected', 'unknown', 'suppressed') then
    raise exception 'invalid result';
  end if;
  if p_result in ('sent', 'tidy_scheduled', 'tidied') and nullif(btrim(coalesce(p_provider_id, '')), '') is null then
    raise exception 'receipt required';
  end if;
  update pipeline.highlevel_lead_outbox o
     set state = case
           when p_result = 'sent' then 'sent'
           when p_result = 'tidied' then 'tidied'
           when p_result = 'tidy_scheduled' then 'tidy_due'
           when p_result = 'suppressed' then 'exhausted'
           when o.attempts >= 8 then 'exhausted'
           else 'pending' end,
         contact_id = coalesce(nullif(left(coalesce(p_contact_id, ''), 80), ''), o.contact_id),
         opportunity_id = coalesce(nullif(left(coalesce(p_opportunity_id, ''), 80), ''), o.opportunity_id),
         provider_id = case when p_result in ('sent', 'tidy_scheduled', 'tidied') then left(p_provider_id, 200) else o.provider_id end,
         last_error = case when p_result in ('sent', 'tidy_scheduled', 'tidied') then null else left(coalesce(p_error, p_result), 200) end,
         attempts = case when p_result = 'tidy_scheduled' then 0 else o.attempts end,
         next_attempt_at = case
           when p_result = 'tidy_scheduled' then now() + interval '3 minutes'
           else now() + make_interval(secs => greatest(30, least(coalesce(p_retry_seconds, 60), 3600)))
         end,
         lease_id = null, lease_until = null, updated_at = now()
   where o.id = p_id and o.lease_id = p_lease_id and o.state in ('sending', 'tidying');
  get diagnostics n = row_count;
  return n = 1;
end $$;

revoke all on function public.highlevel_lead_claim(int) from public, anon, authenticated;
revoke all on function public.highlevel_lead_finish(uuid, uuid, text, text, text, text, int, text) from public, anon, authenticated;
grant execute on function public.highlevel_lead_enqueue(text, text, jsonb) to service_role;
grant execute on function public.highlevel_lead_claim(int) to service_role;
grant execute on function public.highlevel_lead_finish(uuid, uuid, text, text, text, text, int, text) to service_role;

commit;
