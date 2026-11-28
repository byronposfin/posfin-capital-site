-- Locked LOR workflow. Every lead or case insert creates pre-LOR version 1
-- with status draft. Later versions are insert-only. The only forward steps
-- are draft -> built -> approved -> released. Approval must be Byron or Chris.
-- Engagement letters, placements and solicitor introductions require a
-- released version, which itself requires that approval.
--
-- Gate choice: released, not merely approved. Placement and solicitor
-- introduction stay blocked until staff have released the report.

alter table pipeline.lor_versions alter column lead_id drop not null;
alter table pipeline.lor_versions add column if not exists case_key text;
alter table pipeline.lor_versions add column if not exists source_table text;
alter table pipeline.lor_versions add column if not exists source_id text;
alter table pipeline.lor_versions add column if not exists status text;
alter table pipeline.lor_versions add column if not exists approver text;
alter table pipeline.lor_versions add column if not exists approved_at timestamptz;

update pipeline.lor_versions
set case_key = 'web:' || lead_id::text,
    source_table = 'pipeline.web_leads',
    source_id = lead_id::text,
    status = case
      when pdf_sha256 is not null or coalesce(storage_path, '') not like 'pre-lor/%' then 'built'
      else coalesce(status, 'draft')
    end
where case_key is null and lead_id is not null;

alter table pipeline.lor_versions alter column status set default 'draft';
alter table pipeline.lor_versions alter column status set not null;

alter table pipeline.lor_versions drop constraint if exists lor_versions_status_check;
alter table pipeline.lor_versions
  add constraint lor_versions_status_check
  check (status in ('draft', 'built', 'approved', 'released'));

create unique index if not exists lor_versions_case_version
  on pipeline.lor_versions (case_key, version_no);

alter table pipeline.lor_versions drop constraint if exists lor_versions_lead_hash;
alter table pipeline.lor_versions drop constraint if exists lor_versions_path;
create unique index if not exists lor_versions_lead_hash
  on pipeline.lor_versions (lead_id, input_hash)
  where status = 'built';
create unique index if not exists lor_versions_path_draft
  on pipeline.lor_versions (storage_path)
  where status = 'draft';
create unique index if not exists lor_versions_path_built
  on pipeline.lor_versions (storage_path)
  where status = 'built';

create or replace function pipeline.lor_actor(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case lower(btrim(coalesce(p_name, '')))
    when 'byron' then 'Byron'
    when 'byron hill' then 'Byron'
    when 'bh' then 'Byron'
    when 'chris' then 'Chris'
    when 'chris shipton' then 'Chris'
    else null
  end
$$;

create or replace function pipeline.lor_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
  v_version integer;
  v_actor text;
begin
  if tg_op = 'UPDATE' then
    if new.lead_id is distinct from old.lead_id
       or new.case_key is distinct from old.case_key
       or new.source_table is distinct from old.source_table
       or new.source_id is distinct from old.source_id
       or new.enrichment_id is distinct from old.enrichment_id
       or new.reference is distinct from old.reference
       or new.version_no is distinct from old.version_no
       or new.input_hash is distinct from old.input_hash
       or new.title is distinct from old.title
       or new.snapshot is distinct from old.snapshot
       or new.diff_summary is distinct from old.diff_summary
       or new.flags is distinct from old.flags
       or new.storage_bucket is distinct from old.storage_bucket
       or new.storage_path is distinct from old.storage_path
       or new.pdf_sha256 is distinct from old.pdf_sha256
       or new.created_at is distinct from old.created_at
       or new.status is distinct from old.status
       or new.approver is distinct from old.approver
       or new.approved_at is distinct from old.approved_at
       or new.lor_released_at is distinct from old.lor_released_at
       or new.released_by is distinct from old.released_by
       or new.call_scheduled_at is distinct from old.call_scheduled_at
       or new.call_with is distinct from old.call_with
    then
      raise exception 'lor version content is immutable';
    end if;
    return new;
  end if;

  if tg_op <> 'INSERT' then
    return new;
  end if;
  if new.case_key is null or btrim(new.case_key) = '' then
    raise exception 'lor case_key is required';
  end if;
  perform pg_advisory_xact_lock(hashtext(new.case_key));
  select v.status, v.version_no
    into v_status, v_version
  from pipeline.lor_versions v
  where v.case_key = new.case_key
  order by v.version_no desc
  limit 1;

  if v_status is null then
    if new.status is distinct from 'draft' or coalesce(new.version_no, 1) <> 1 then
      raise exception 'first LOR version must be draft version 1';
    end if;
    new.version_no := 1;
    new.status := 'draft';
    return new;
  end if;

  if new.version_no is null or new.version_no <> v_version + 1 then
    raise exception 'LOR versions must be appended in order';
  end if;

  if not (
    (v_status = 'draft' and new.status in ('draft', 'built'))
    or (v_status = 'built' and new.status in ('built', 'approved'))
    or (v_status = 'approved' and new.status = 'released')
  ) then
    raise exception 'LOR status cannot skip or move backward from % to %', v_status, new.status;
  end if;

  if new.status = 'approved' then
    v_actor := pipeline.lor_actor(new.approver);
    if v_actor is null then
      raise exception 'LOR approval requires Byron or Chris';
    end if;
    new.approver := v_actor;
    new.approved_at := coalesce(new.approved_at, now());
  end if;

  if new.status = 'released' then
    if not exists (
      select 1 from pipeline.lor_versions prior
      where prior.case_key = new.case_key
        and prior.status = 'approved'
        and prior.approver in ('Byron', 'Chris')
    ) then
      raise exception 'LOR release requires Byron or Chris approval';
    end if;
    new.lor_released_at := coalesce(new.lor_released_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists lor_versions_guard on pipeline.lor_versions;
create trigger lor_versions_guard
  before insert or update on pipeline.lor_versions
  for each row execute function pipeline.lor_versions_guard();

create or replace function pipeline.lor_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'lor versions cannot be deleted';
end;
$$;

drop trigger if exists lor_versions_no_delete on pipeline.lor_versions;
create trigger lor_versions_no_delete
  before delete on pipeline.lor_versions
  for each row execute function pipeline.lor_no_delete();

create or replace function pipeline.lor_insert_draft(
  p_case_key text,
  p_source_table text,
  p_source_id text,
  p_lead_id uuid,
  p_reference text,
  p_address text,
  p_postcode text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
begin
  if exists (select 1 from pipeline.lor_versions v where v.case_key = p_case_key) then
    return;
  end if;
  insert into pipeline.lor_versions (
    lead_id, case_key, source_table, source_id, reference, version_no, input_hash,
    title, snapshot, diff_summary, flags, storage_bucket, storage_path, status
  ) values (
    p_lead_id, p_case_key, p_source_table, p_source_id, p_reference, 1,
    'draft:' || p_case_key || ':1',
    'Lending Options Report',
    jsonb_build_object(
      'status', 'draft',
      'title', 'Lending Options Report',
      'address', nullif(btrim(coalesce(p_address, '')), ''),
      'postcode', nullif(btrim(coalesce(p_postcode, '')), ''),
      'notice', 'Indicative only. This is not an offer of finance or a mortgage offer',
      'broker', 'Posfin Capital Limited is a credit broker, not a lender.',
      'warning', 'YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.'
    ),
    '[]'::jsonb,
    '[]'::jsonb,
    'lor-reports',
    'pre-lor/' || p_case_key || '/v1',
    'draft'
  );
end;
$$;

create or replace function pipeline.ensure_pre_lor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_id text := coalesce(v_row->>'id', v_row->>'case_id');
  v_key text;
  v_lead uuid;
  v_ref text;
  v_address text;
  v_postcode text;
begin
  if tg_op = 'UPDATE' and tg_table_name = 'web_leads'
     and v_row->>'security_address' is not distinct from v_old->>'security_address'
     and v_row->>'security_postcode' is not distinct from v_old->>'security_postcode' then
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'leads'
     and v_row->>'property_address_full' is not distinct from v_old->>'property_address_full'
     and v_row->>'property_address_line1' is not distinct from v_old->>'property_address_line1'
     and v_row->>'property_postcode' is not distinct from v_old->>'property_postcode' then
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name not in ('web_leads', 'leads') then
    return new;
  end if;
  if tg_table_schema = 'pipeline' and tg_table_name = 'web_leads' then
    v_key := 'web:' || v_id;
    v_lead := v_id::uuid;
    v_ref := v_row->>'reference';
    v_address := v_row->>'security_address';
    v_postcode := v_row->>'security_postcode';
  elsif tg_table_schema = 'public' and tg_table_name = 'leads' then
    v_key := 'crm:' || v_id;
    v_ref := v_id;
    v_address := coalesce(v_row->>'property_address_full', v_row->>'property_address_line1');
    v_postcode := v_row->>'property_postcode';
  elsif tg_table_schema = 'pipeline' and tg_table_name = 'case_register' then
    v_key := 'register:' || v_id;
    v_ref := v_row->>'case_ref';
  elsif tg_table_schema = 'public' and tg_table_name = 'router_cases' then
    v_key := 'router:' || coalesce(v_row->>'case_id', v_id);
    v_ref := coalesce(v_row->>'case_id', v_id);
    v_id := coalesce(v_row->>'case_id', v_id);
    v_address := v_row->>'security_address';
  elsif tg_table_schema = 'public' and tg_table_name = 'compliance_voice_cases' then
    v_key := 'voice:' || v_id;
    v_ref := coalesce(v_row->>'slug', v_id);
    v_address := coalesce(v_row->'document'->>'security_address', v_row->'document'->>'address');
    v_postcode := coalesce(v_row->'document'->>'security_postcode', v_row->'document'->>'postcode');
  else
    return new;
  end if;
  if tg_op = 'UPDATE' then
    perform pipeline.lor_append_address_draft(v_key, tg_table_schema || '.' || tg_table_name, v_id, v_lead, v_ref, v_address, v_postcode);
  else
    perform pipeline.lor_insert_draft(v_key, tg_table_schema || '.' || tg_table_name, v_id, v_lead, v_ref, v_address, v_postcode);
  end if;
  return new;
end;
$$;

create or replace function pipeline.lor_append_address_draft(
  p_case_key text,
  p_source_table text,
  p_source_id text,
  p_lead_id uuid,
  p_reference text,
  p_address text,
  p_postcode text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_status text;
  v_version integer;
begin
  if not exists (select 1 from pipeline.lor_versions v where v.case_key = p_case_key) then
    perform pipeline.lor_insert_draft(p_case_key, p_source_table, p_source_id, p_lead_id, p_reference, p_address, p_postcode);
    return;
  end if;
  select v.status, v.version_no into v_status, v_version
  from pipeline.lor_versions v
  where v.case_key = p_case_key
  order by v.version_no desc
  limit 1;
  if v_status is distinct from 'draft' then
    return;
  end if;
  insert into pipeline.lor_versions (
    lead_id, case_key, source_table, source_id, reference, version_no, input_hash,
    title, snapshot, diff_summary, flags, storage_bucket, storage_path, status
  ) values (
    p_lead_id, p_case_key, p_source_table, p_source_id, p_reference, v_version + 1,
    'draft:' || p_case_key || ':' || (v_version + 1)::text,
    'Lending Options Report',
    jsonb_build_object(
      'status', 'draft',
      'title', 'Lending Options Report',
      'address', nullif(btrim(coalesce(p_address, '')), ''),
      'postcode', nullif(btrim(coalesce(p_postcode, '')), ''),
      'notice', 'Indicative only. This is not an offer of finance or a mortgage offer',
      'broker', 'Posfin Capital Limited is a credit broker, not a lender.',
      'warning', 'YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.'
    ),
    '[]'::jsonb,
    '[]'::jsonb,
    'lor-reports',
    'pre-lor/' || p_case_key || '/v' || (v_version + 1)::text,
    'draft'
  );
end;
$$;

drop trigger if exists web_leads_pre_lor on pipeline.web_leads;
create trigger web_leads_pre_lor
  after insert on pipeline.web_leads
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists web_leads_pre_lor_address on pipeline.web_leads;
create trigger web_leads_pre_lor_address
  after update of security_address, security_postcode on pipeline.web_leads
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists leads_pre_lor on public.leads;
create trigger leads_pre_lor
  after insert on public.leads
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists leads_pre_lor_address on public.leads;
create trigger leads_pre_lor_address
  after update of property_address_full, property_address_line1, property_postcode on public.leads
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists case_register_pre_lor on pipeline.case_register;
create trigger case_register_pre_lor
  after insert on pipeline.case_register
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists router_cases_pre_lor on public.router_cases;
create trigger router_cases_pre_lor
  after insert on public.router_cases
  for each row execute function pipeline.ensure_pre_lor();

drop trigger if exists voice_cases_pre_lor on public.compliance_voice_cases;
create trigger voice_cases_pre_lor
  after insert on public.compliance_voice_cases
  for each row execute function pipeline.ensure_pre_lor();

create or replace function pipeline.lor_released(p_case_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from pipeline.lor_versions v
    where v.case_key = p_case_key
      and v.status = 'released'
      and exists (
        select 1 from pipeline.lor_versions approved
        where approved.case_key = p_case_key
          and approved.status = 'approved'
          and approved.approver in ('Byron', 'Chris')
      )
  );
$$;

create or replace function pipeline.lor_released_for_ref(p_ref text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(bool_or(
    pipeline.lor_released('web:' || w.id::text)
    or pipeline.lor_released('register:' || c.id::text)
    or pipeline.lor_released('crm:' || l.id::text)
  ), false)
  from (select p_ref as ref) seed
  left join pipeline.web_leads w on w.reference = seed.ref or w.id::text = seed.ref
  left join pipeline.case_register c on c.case_ref = seed.ref or c.id::text = seed.ref
  left join public.leads l on l.id::text = seed.ref;
$$;

create or replace function pipeline.assert_lor_released(p_case_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not pipeline.lor_released(p_case_key) then
    raise exception 'released LOR required' using errcode = '42501';
  end if;
end;
$$;

create or replace function pipeline.lor_require_released()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean := false;
  v_id text;
  v_ref text;
begin
  if tg_table_name = 'placed_cases' then
    v_ref := new.case_ref;
    v_ok := pipeline.lor_released_for_ref(v_ref);
  elsif tg_table_name = 'placements' then
    v_id := new.lead_id::text;
    v_ok := pipeline.lor_released('crm:' || v_id) or pipeline.lor_released('web:' || v_id);
  elsif tg_table_name = 'lizzie_placement_dispatches' then
    v_id := new.lead_id::text;
    v_ok := pipeline.lor_released('crm:' || v_id) or pipeline.lor_released('web:' || v_id);
  elsif tg_table_name in ('placement_attempts', 'portal_placements') then
    v_id := new.case_id::text;
    v_ok := pipeline.lor_released('register:' || v_id)
         or pipeline.lor_released('web:' || v_id)
         or pipeline.lor_released('crm:' || v_id);
  elsif tg_table_name in ('engagement_letters', 'solicitor_intros') then
    v_ok := pipeline.lor_released(new.case_key);
  end if;
  if not v_ok then
    raise exception 'released LOR required before %', tg_table_name using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists placement_attempts_require_lor on pipeline.placement_attempts;
create trigger placement_attempts_require_lor
  before insert on pipeline.placement_attempts
  for each row execute function pipeline.lor_require_released();

drop trigger if exists portal_placements_require_lor on pipeline.portal_placements;
create trigger portal_placements_require_lor
  before insert on pipeline.portal_placements
  for each row execute function pipeline.lor_require_released();

drop trigger if exists placements_require_lor on public.placements;
create trigger placements_require_lor
  before insert on public.placements
  for each row execute function pipeline.lor_require_released();

drop trigger if exists lizzie_placement_require_lor on public.lizzie_placement_dispatches;
create trigger lizzie_placement_require_lor
  before insert on public.lizzie_placement_dispatches
  for each row execute function pipeline.lor_require_released();

drop trigger if exists placed_cases_require_lor on public.placed_cases;
create trigger placed_cases_require_lor
  before insert on public.placed_cases
  for each row execute function pipeline.lor_require_released();

create table if not exists pipeline.engagement_letters (
  id uuid primary key default gen_random_uuid(),
  case_key text not null,
  case_ref text,
  created_at timestamptz not null default now()
);

create table if not exists pipeline.solicitor_intros (
  id uuid primary key default gen_random_uuid(),
  case_key text not null,
  firm text,
  created_at timestamptz not null default now()
);

alter table pipeline.engagement_letters enable row level security;
alter table pipeline.engagement_letters force row level security;
alter table pipeline.solicitor_intros enable row level security;
alter table pipeline.solicitor_intros force row level security;
revoke all on pipeline.engagement_letters from public, anon, authenticated;
revoke all on pipeline.solicitor_intros from public, anon, authenticated;
grant select, insert on pipeline.engagement_letters to service_role;
grant select, insert on pipeline.solicitor_intros to service_role;

drop trigger if exists engagement_letters_require_lor on pipeline.engagement_letters;
create trigger engagement_letters_require_lor
  before insert on pipeline.engagement_letters
  for each row execute function pipeline.lor_require_released();

drop trigger if exists solicitor_intros_require_lor on pipeline.solicitor_intros;
create trigger solicitor_intros_require_lor
  before insert on pipeline.solicitor_intros
  for each row execute function pipeline.lor_require_released();

create or replace function pipeline.claim_property_enrichment(p_limit integer default 1, p_lead_id uuid default null)
returns table (id uuid, lead_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
begin
  return query
  with due as (
    select e.id
    from pipeline.property_enrichment e
    where (e.status = 'pending'
       or (e.status = 'running' and e.updated_at < now() - interval '3 minutes'))
      and (p_lead_id is null or e.lead_id = p_lead_id)
    order by e.updated_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 1), 5))
  )
  update pipeline.property_enrichment e
     set status = 'running', updated_at = now(), error = null
    from due
   where e.id = due.id
  returning e.id, e.lead_id;
end;
$$;

revoke all on function pipeline.lor_actor(text) from public, anon, authenticated;
revoke all on function pipeline.lor_versions_guard() from public, anon, authenticated;
revoke all on function pipeline.lor_no_delete() from public, anon, authenticated;
revoke all on function pipeline.lor_insert_draft(text, text, text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function pipeline.lor_append_address_draft(text, text, text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function pipeline.ensure_pre_lor() from public, anon, authenticated;
revoke all on function pipeline.lor_released(text) from public, anon, authenticated;
revoke all on function pipeline.lor_released_for_ref(text) from public, anon, authenticated;
revoke all on function pipeline.assert_lor_released(text) from public, anon, authenticated;
revoke all on function pipeline.lor_require_released() from public, anon, authenticated;
create or replace function pipeline.append_lor_status(
  p_case_key text,
  p_status text,
  p_approver text default null,
  p_released_by text default null,
  p_call_with text default null,
  p_call_at timestamptz default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_id uuid;
begin
  if p_status not in ('approved', 'released') then
    raise exception 'append_lor_status only records approval or release';
  end if;
  insert into pipeline.lor_versions (
    lead_id, enrichment_id, reference, version_no, input_hash, title, snapshot,
    diff_summary, flags, storage_bucket, storage_path, pdf_sha256,
    case_key, source_table, source_id, status, approver,
    lor_released_at, released_by, call_with, call_scheduled_at
  )
  select
    src.lead_id, src.enrichment_id, src.reference, src.version_no + 1, src.input_hash, src.title, src.snapshot,
    '[]'::jsonb, src.flags, src.storage_bucket, src.storage_path, src.pdf_sha256,
    src.case_key, src.source_table, src.source_id, p_status,
    case when p_status = 'approved' then p_approver else null end,
    case when p_status = 'released' then now() else null end,
    case when p_status = 'released' then nullif(btrim(coalesce(p_released_by, '')), '') else null end,
    case when p_status = 'released' then p_call_with else null end,
    case when p_status = 'released' then p_call_at else null end
  from pipeline.lor_versions src
  where src.case_key = p_case_key
  order by src.version_no desc
  limit 1
  returning id into v_id;
  if v_id is null then
    raise exception 'no LOR version to append';
  end if;
  return v_id;
end;
$$;

revoke all on function pipeline.claim_property_enrichment(integer, uuid) from public, anon, authenticated;
revoke all on function pipeline.append_lor_status(text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function pipeline.lor_released(text) to service_role;
grant execute on function pipeline.lor_released_for_ref(text) to service_role;
grant execute on function pipeline.assert_lor_released(text) to service_role;
grant execute on function pipeline.claim_property_enrichment(integer, uuid) to service_role;
grant execute on function pipeline.ensure_pre_lor() to service_role, anon, authenticated;
grant execute on function pipeline.lor_versions_guard() to service_role, anon, authenticated;
grant execute on function pipeline.lor_no_delete() to service_role, anon, authenticated;
grant execute on function pipeline.lor_require_released() to service_role, anon, authenticated;
grant execute on function pipeline.lor_insert_draft(text, text, text, uuid, text, text, text) to service_role;
grant execute on function pipeline.lor_append_address_draft(text, text, text, uuid, text, text, text) to service_role;
grant execute on function pipeline.append_lor_status(text, text, text, text, text, timestamptz) to service_role;
