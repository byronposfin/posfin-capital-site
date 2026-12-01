-- Deal-flow board, stage history, and Meta lead alerts.
-- DO NOT APPLY to production project vgflcrfaudrvrdmxjdtl until Byron approves this pull request.
-- Additive only. No deletes. No updates of existing case_register or leads rows.
-- A failure inside the lead trigger is swallowed so an insert into public.leads still commits.

create schema if not exists pipeline;

create table if not exists pipeline.board_placements (
  card_key text primary key check (char_length(card_key) between 3 and 80),
  lead_id uuid,
  case_ref text,
  stage text not null,
  manual boolean not null default false,
  owner text,
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint board_placements_stage_check check (stage in (
    'raw_lead', 'opener_sent', 'new_triage', 'contacting', 'fact_find',
    'lor_requested', 'el_issued', 'el_sent', 'el_signed', 'parked', 'completed'
  ))
);

create table if not exists pipeline.stage_history (
  id bigint generated always as identity primary key,
  card_key text not null,
  lead_id uuid,
  case_ref text,
  from_stage text,
  to_stage text not null,
  moved_by text not null,
  moved_at timestamptz not null default now(),
  source text not null check (source in ('manual', 'milestone', 'intake')),
  milestone text,
  note text
);

create unique index if not exists stage_history_milestone_once
  on pipeline.stage_history (card_key, milestone)
  where milestone is not null and milestone <> '';

create index if not exists stage_history_card_idx
  on pipeline.stage_history (card_key, moved_at);

create table if not exists pipeline.stage_audit (
  id bigint generated always as identity primary key,
  card_key text not null,
  actor text not null,
  acted_at timestamptz not null default now(),
  from_stage text,
  to_stage text,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists stage_audit_card_idx
  on pipeline.stage_audit (card_key, acted_at);

create table if not exists pipeline.lead_case_links (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null,
  case_ref text not null,
  match_on text not null check (match_on in ('email', 'phone', 'reference', 'manual')),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  unique (lead_id, case_ref)
);

alter table pipeline.case_register add column if not exists email text;
alter table pipeline.case_register add column if not exists phone text;
alter table pipeline.case_register add column if not exists stage text;
alter table pipeline.case_register add column if not exists status text;

create table if not exists pipeline.meta_lead_notify_outbox (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique,
  is_test boolean not null default false,
  state text not null default 'pending' check (state in ('pending', 'sending', 'sent', 'partial', 'failed')),
  email_state text not null default 'pending',
  telegram_state text not null default 'pending',
  whatsapp_state text not null default 'pending',
  sheet_state text not null default 'pending',
  attempts int not null default 0 check (attempts between 0 and 8),
  lease_id uuid,
  lease_until timestamptz,
  payload jsonb not null default '{}'::jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table pipeline.board_placements enable row level security;
alter table pipeline.board_placements force row level security;
alter table pipeline.stage_history enable row level security;
alter table pipeline.stage_history force row level security;
alter table pipeline.stage_audit enable row level security;
alter table pipeline.stage_audit force row level security;
alter table pipeline.lead_case_links enable row level security;
alter table pipeline.lead_case_links force row level security;
alter table pipeline.meta_lead_notify_outbox enable row level security;
alter table pipeline.meta_lead_notify_outbox force row level security;

revoke all on pipeline.board_placements from public, anon, authenticated;
revoke all on pipeline.stage_history from public, anon, authenticated;
revoke all on pipeline.stage_audit from public, anon, authenticated;
revoke all on pipeline.lead_case_links from public, anon, authenticated;
revoke all on pipeline.meta_lead_notify_outbox from public, anon, authenticated;

grant select, insert, update on pipeline.board_placements to service_role;
grant select, insert on pipeline.stage_history to service_role;
grant select, insert on pipeline.stage_audit to service_role;
grant select, insert on pipeline.lead_case_links to service_role;
grant select, insert, update on pipeline.meta_lead_notify_outbox to service_role;

create or replace function pipeline.board_stage_rank(p_stage text)
returns int
language sql
immutable
as $$
  select case p_stage
    when 'raw_lead' then 1
    when 'opener_sent' then 2
    when 'new_triage' then 3
    when 'contacting' then 4
    when 'fact_find' then 5
    when 'lor_requested' then 6
    when 'el_issued' then 7
    when 'el_sent' then 8
    when 'el_signed' then 9
    when 'completed' then 10
    else 0
  end
$$;

create or replace function pipeline.board_phone_key(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  d text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if d = '' then return ''; end if;
  if left(d, 2) = '44' and length(d) > 10 then d := substring(d from 3); end if;
  if left(d, 1) = '0' then d := substring(d from 2); end if;
  if length(d) < 10 then return ''; end if;
  return d;
end $$;

create or replace function pipeline.board_is_test(p_row jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  source text := coalesce(p_row->>'source', '');
  name text := coalesce(p_row->>'full_name', p_row->>'case_label', '');
  hold text := coalesce(p_row->>'contact_hold_reason', '');
  ref text := coalesce(p_row->>'case_ref', '');
begin
  if source in ('web_factfind_test', 'fr_factfind_test') then return true; end if;
  if coalesce(p_row->>'is_test', '') in ('true', 't') then return true; end if;
  if ref like 'TEST-%' then return true; end if;
  if name ~* '(^|[^A-Za-z])test([^A-Za-z]|$)' then return true; end if;
  if hold ~* 'do not contact|synthetic test' then return true; end if;
  if coalesce(p_row#>>'{raw_answers,_is_test}', '') in ('true', 't') then return true; end if;
  return false;
end $$;

create or replace function pipeline.board_apply_stage(
  p_card_key text,
  p_lead_id uuid,
  p_case_ref text,
  p_to text,
  p_actor text,
  p_source text,
  p_milestone text,
  p_note text,
  p_owner text default null
) returns jsonb
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row pipeline.board_placements%rowtype;
  v_from text;
  v_rank int;
  v_next int;
begin
  if p_source not in ('manual', 'milestone', 'intake') then
    return jsonb_build_object('ok', false, 'reason', 'bad_source');
  end if;
  if p_to not in (
    'raw_lead', 'opener_sent', 'new_triage', 'contacting', 'fact_find',
    'lor_requested', 'el_issued', 'el_sent', 'el_signed', 'parked', 'completed'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'bad_stage');
  end if;
  if p_card_key is null or char_length(p_card_key) < 3 then
    return jsonb_build_object('ok', false, 'reason', 'bad_card');
  end if;

  select * into v_row from pipeline.board_placements where card_key = p_card_key;
  if found and v_row.manual and p_source <> 'manual' then
    return jsonb_build_object('ok', true, 'applied', false, 'reason', 'manual_override', 'stage', v_row.stage);
  end if;

  v_from := v_row.stage;
  v_rank := pipeline.board_stage_rank(v_from);
  v_next := pipeline.board_stage_rank(p_to);

  if p_source = 'intake' and found then
    return jsonb_build_object('ok', true, 'applied', false, 'reason', 'already_placed', 'stage', v_from);
  end if;

  if p_source = 'milestone' and found and p_to <> 'parked' and v_next < v_rank then
    return jsonb_build_object('ok', true, 'applied', false, 'reason', 'not_forward', 'stage', v_from);
  end if;

  if found and v_from = p_to and p_source <> 'manual' and coalesce(p_milestone, '') = '' then
    return jsonb_build_object('ok', true, 'applied', false, 'reason', 'unchanged', 'stage', p_to);
  end if;

  if coalesce(p_milestone, '') <> '' and exists (
    select 1 from pipeline.stage_history h
    where h.card_key = p_card_key and h.milestone = p_milestone
  ) then
    return jsonb_build_object('ok', true, 'applied', false, 'reason', 'milestone_already_recorded', 'stage', coalesce(v_from, p_to));
  end if;

  insert into pipeline.board_placements (card_key, lead_id, case_ref, stage, manual, owner, updated_by, updated_at)
  values (
    p_card_key, p_lead_id, nullif(p_case_ref, ''), p_to,
    p_source = 'manual', nullif(p_owner, ''), left(coalesce(p_actor, 'system'), 80), now()
  )
  on conflict (card_key) do update set
    stage = excluded.stage,
    manual = case when p_source = 'manual' then true else pipeline.board_placements.manual end,
    owner = coalesce(excluded.owner, pipeline.board_placements.owner),
    lead_id = coalesce(excluded.lead_id, pipeline.board_placements.lead_id),
    case_ref = coalesce(excluded.case_ref, pipeline.board_placements.case_ref),
    updated_by = excluded.updated_by,
    updated_at = now();

  insert into pipeline.stage_history (card_key, lead_id, case_ref, from_stage, to_stage, moved_by, source, milestone, note)
  values (
    p_card_key, p_lead_id, nullif(p_case_ref, ''), v_from, p_to,
    left(coalesce(nullif(p_actor, ''), 'system'), 80), p_source, nullif(p_milestone, ''), left(coalesce(p_note, ''), 500)
  );

  insert into pipeline.stage_audit (card_key, actor, from_stage, to_stage, action, detail)
  values (
    p_card_key, left(coalesce(nullif(p_actor, ''), 'system'), 80), v_from, p_to, p_source,
    jsonb_build_object('milestone', p_milestone, 'note', left(coalesce(p_note, ''), 500), 'lead_id', p_lead_id, 'case_ref', p_case_ref)
  );

  return jsonb_build_object('ok', true, 'applied', true, 'from', v_from, 'to', p_to, 'stage', p_to);
end $$;

create or replace function pipeline.board_milestone_stage(p_milestone text)
returns text
language sql
immutable
as $$
  select case p_milestone
    when 'fact_find_completed' then 'fact_find'
    when 'lor_built' then 'fact_find'
    when 'lor_sent' then 'lor_requested'
    when 'terms_received' then 'el_issued'
    when 'el_sent' then 'el_sent'
    when 'el_signed' then 'el_signed'
    when 'valuation_booked' then 'el_signed'
    when 'valuation_done' then 'el_signed'
    when 'legals_instructed' then 'el_signed'
    when 'completion' then 'completed'
    else null
  end
$$;

create or replace function pipeline.board_status_stage(p_status text)
returns text
language sql
immutable
as $$
  select case lower(btrim(coalesce(p_status, '')))
    when 'declined' then 'parked'
    when 'statements_received' then 'fact_find'
    when 'statements_reviewed' then 'fact_find'
    when 'contacted' then 'contacting'
    when 'call_slot_selected' then 'new_triage'
    else 'raw_lead'
  end
$$;

create or replace function pipeline.board_register_stage(p_stage text, p_status text)
returns text
language plpgsql
immutable
as $$
declare
  blob text := lower(btrim(coalesce(p_stage, '') || ' ' || coalesce(p_status, '')));
begin
  if blob ~ 'closed|dormant|completed' and blob !~ 'completion pending' then return 'completed'; end if;
  if blob ~ 'completion|legal|valuation|el signed|application' then return 'el_signed'; end if;
  if blob ~ 'terms' then return 'el_issued'; end if;
  if blob ~ 'placement|lor sent|lor requested' then return 'lor_requested'; end if;
  if blob ~ 'pre-lor|pre lor|packaging|fact' then return 'fact_find'; end if;
  if blob ~ 'park|declin|on hold|dead|ghost' then return 'parked'; end if;
  if blob ~ 'opener' then return 'opener_sent'; end if;
  if blob ~ 'triage|qualify' then return 'new_triage'; end if;
  if blob ~ 'contact' then return 'contacting'; end if;
  if btrim(coalesce(p_stage, '')) = '' or blob ~ 'raw|enquiry|inquiry' then return 'raw_lead'; end if;
  return 'fact_find';
end $$;

create or replace function pipeline.board_caller_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return true;
  end if;
  begin
    if auth.role() = 'service_role' then
      return true;
    end if;
  exception when undefined_function then
    return false;
  end;
  return false;
end $$;

create or replace function public.record_board_move(
  p_card_key text,
  p_lead_id uuid,
  p_case_ref text,
  p_to text,
  p_actor text,
  p_source text,
  p_milestone text,
  p_note text,
  p_owner text
) returns jsonb
language plpgsql
security definer
set search_path = pipeline, public
as $$
begin
  if not pipeline.board_caller_ok() then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  return pipeline.board_apply_stage(p_card_key, p_lead_id, p_case_ref, p_to, p_actor, coalesce(nullif(p_source, ''), 'manual'), p_milestone, p_note, p_owner);
end $$;

create or replace function public.record_board_milestone(
  p_card_key text,
  p_lead_id uuid,
  p_case_ref text,
  p_milestone text,
  p_actor text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_stage text := pipeline.board_milestone_stage(p_milestone);
begin
  if not pipeline.board_caller_ok() then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if v_stage is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_milestone');
  end if;
  return pipeline.board_apply_stage(
    p_card_key, p_lead_id, p_case_ref, v_stage,
    coalesce(nullif(p_actor, ''), 'system'), 'milestone', p_milestone, coalesce(p_note, p_milestone), null
  );
end $$;

revoke all on function public.record_board_move(text, uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.record_board_milestone(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_board_move(text, uuid, text, text, text, text, text, text, text) to service_role;
grant execute on function public.record_board_milestone(text, uuid, text, text, text, text) to service_role;

create or replace function pipeline.board_link_lead(p_row jsonb)
returns void
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_lead uuid := nullif(p_row->>'id', '')::uuid;
  v_email text := lower(btrim(coalesce(p_row->>'email', '')));
  v_phone text := pipeline.board_phone_key(p_row->>'phone');
  v_match text;
  v_count int;
begin
  if v_lead is null or pipeline.board_is_test(p_row) then return; end if;
  if to_regclass('pipeline.case_register') is null then return; end if;
  if v_email like '%@%' then
    execute 'select count(*) from pipeline.case_register c where lower(btrim(coalesce(c.email, ''''))) = $1 and coalesce(c.case_ref, '''') not like ''TEST-%'''
      into v_count using v_email;
    if v_count = 1 then
      execute 'select c.case_ref from pipeline.case_register c where lower(btrim(coalesce(c.email, ''''))) = $1 and coalesce(c.case_ref, '''') not like ''TEST-%'' limit 1'
        into v_match using v_email;
      insert into pipeline.lead_case_links (lead_id, case_ref, match_on, is_test)
      values (v_lead, v_match, 'email', false)
      on conflict (lead_id, case_ref) do nothing;
      return;
    end if;
    if v_count > 1 then return; end if;
  end if;
  if v_phone <> '' then
    execute $sql$
      select count(*) from pipeline.case_register c
      where pipeline.board_phone_key(c.phone) = $1
        and coalesce(c.case_ref, '') not like 'TEST-%'
        and (lower(btrim(coalesce(c.email, ''))) = '' or $2 = '' or lower(btrim(coalesce(c.email, ''))) = $2)
    $sql$ into v_count using v_phone, v_email;
    if v_count = 1 then
      execute $sql$
        select c.case_ref from pipeline.case_register c
        where pipeline.board_phone_key(c.phone) = $1
          and coalesce(c.case_ref, '') not like 'TEST-%'
          and (lower(btrim(coalesce(c.email, ''))) = '' or $2 = '' or lower(btrim(coalesce(c.email, ''))) = $2)
        limit 1
      $sql$ into v_match using v_phone, v_email;
      insert into pipeline.lead_case_links (lead_id, case_ref, match_on, is_test)
      values (v_lead, v_match, 'phone', false)
      on conflict (lead_id, case_ref) do nothing;
    end if;
  end if;
exception when others then
  return;
end $$;

create or replace function pipeline.board_on_lead()
returns trigger
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row jsonb := to_jsonb(NEW);
  v_key text := 'lead:' || NEW.id::text;
  v_status text := pipeline.board_status_stage(v_row->>'status');
  v_test boolean := pipeline.board_is_test(v_row);
  v_source text := coalesce(v_row->>'source', '');
begin
  perform pipeline.board_apply_stage(v_key, NEW.id, null, 'raw_lead', 'system', 'intake', null, 'Lead arrived in Raw lead', null);
  if v_status is distinct from 'raw_lead' then
    perform pipeline.board_apply_stage(v_key, NEW.id, null, v_status, 'system', 'milestone', 'lead_status_' || lower(coalesce(v_row->>'status', 'new')), 'Lead status ' || coalesce(v_row->>'status', ''), null);
  end if;
  if v_source in ('web_factfind_uk', 'web_factfind_test') or coalesce(v_row#>>'{raw_answers,_factfind_reference}', '') <> '' then
    perform pipeline.board_apply_stage(v_key, NEW.id, null, 'fact_find', 'system', 'milestone', 'fact_find_completed', 'Fact find completed', null);
  end if;
  if tg_op = 'INSERT' and v_source = 'meta_secured_review' then
    insert into pipeline.meta_lead_notify_outbox (lead_id, is_test, payload)
    values (
      NEW.id,
      v_test,
      jsonb_build_object(
        'lead_id', NEW.id,
        'full_name', left(coalesce(v_row->>'full_name', ''), 120),
        'email', left(coalesce(v_row->>'email', ''), 160),
        'phone', left(coalesce(v_row->>'phone', ''), 40),
        'source', v_source,
        'is_test', v_test,
        'form_name', left(coalesce(v_row->>'fb_form_name', ''), 80),
        'campaign_name', left(coalesce(v_row->>'fb_campaign_name', ''), 80),
        'created_at', coalesce(v_row->>'created_at', '')
      )
    )
    on conflict (lead_id) do nothing;
  end if;
  perform pipeline.board_link_lead(v_row);
  return null;
exception when others then
  raise warning 'board_on_lead_skipped';
  return null;
end $$;

drop trigger if exists board_on_lead on public.leads;
create trigger board_on_lead
  after insert or update of status on public.leads
  for each row execute function pipeline.board_on_lead();

create or replace function pipeline.board_on_register()
returns trigger
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row jsonb := to_jsonb(NEW);
  v_ref text := btrim(coalesce(v_row->>'case_ref', ''));
  v_stage text;
begin
  if v_ref = '' then return null; end if;
  v_stage := pipeline.board_register_stage(v_row->>'stage', v_row->>'status');
  perform pipeline.board_apply_stage(
    'case:' || v_ref, null, v_ref, v_stage, 'system', 'milestone',
    'register_' || v_stage, 'Register stage ' || coalesce(v_row->>'stage', v_row->>'status', ''), null
  );
  return null;
exception when others then
  raise warning 'board_on_register_skipped';
  return null;
end $$;

drop trigger if exists board_on_register on pipeline.case_register;
create trigger board_on_register
  after insert or update of stage, status on pipeline.case_register
  for each row execute function pipeline.board_on_register();

create or replace function pipeline.board_on_lor()
returns trigger
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row jsonb := to_jsonb(NEW);
  v_status text := lower(coalesce(v_row->>'status', 'draft'));
  v_milestone text := case when v_status in ('approved', 'released') then 'lor_sent' else 'lor_built' end;
  v_key text;
  v_lead uuid;
begin
  if nullif(v_row->>'case_key', '') is not null then
    v_key := 'case:' || (v_row->>'case_key');
  elsif nullif(v_row->>'lead_id', '') is not null then
    v_key := 'lead:' || (v_row->>'lead_id');
  else
    return null;
  end if;
  begin
    v_lead := nullif(v_row->>'lead_id', '')::uuid;
  exception when others then
    v_lead := null;
  end;
  perform pipeline.board_apply_stage(
    v_key, v_lead, nullif(v_row->>'case_key', ''),
    pipeline.board_milestone_stage(v_milestone), 'system', 'milestone', v_milestone,
    'LOR ' || v_status, null
  );
  return null;
exception when others then
  raise warning 'board_on_lor_skipped';
  return null;
end $$;

do $$
begin
  if to_regclass('pipeline.lor_versions') is null then
    return;
  end if;
  execute 'drop trigger if exists board_on_lor on pipeline.lor_versions';
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'pipeline' and table_name = 'lor_versions' and column_name = 'status'
  ) then
    execute 'create trigger board_on_lor after insert or update of status on pipeline.lor_versions for each row execute function pipeline.board_on_lor()';
  else
    execute 'create trigger board_on_lor after insert on pipeline.lor_versions for each row execute function pipeline.board_on_lor()';
  end if;
end $$;

create or replace function pipeline.board_on_el()
returns trigger
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row jsonb := to_jsonb(NEW);
  v_key text := case when coalesce(v_row->>'case_ref', v_row->>'case_key', '') <> '' then 'case:' || coalesce(v_row->>'case_ref', v_row->>'case_key') else null end;
  v_signed boolean := coalesce(v_row->>'status', '') ilike '%sign%' or nullif(v_row->>'signed_at', '') is not null;
  v_milestone text := case when v_signed then 'el_signed' else 'el_sent' end;
begin
  if v_key is null then return null; end if;
  perform pipeline.board_apply_stage(
    v_key, null, coalesce(v_row->>'case_ref', v_row->>'case_key'),
    pipeline.board_milestone_stage(v_milestone), 'system', 'milestone', v_milestone, v_milestone, null
  );
  return null;
exception when others then
  raise warning 'board_on_el_skipped';
  return null;
end $$;

create or replace function pipeline.board_on_legals()
returns trigger
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  v_row jsonb := to_jsonb(NEW);
  v_ref text := coalesce(v_row->>'case_ref', v_row->>'case_key', '');
begin
  if v_ref = '' then return null; end if;
  perform pipeline.board_apply_stage(
    'case:' || v_ref, null, v_ref, 'el_signed', 'system', 'milestone', 'legals_instructed', 'Legals instructed', null
  );
  return null;
exception when others then
  raise warning 'board_on_legals_skipped';
  return null;
end $$;

-- The DO block above creates triggers that call these functions. Create the
-- triggers again now that the functions exist, for databases where the tables
-- were already present when this migration started.
do $$
begin
  if to_regclass('pipeline.engagement_letters') is not null then
    execute 'drop trigger if exists board_on_el on pipeline.engagement_letters';
    execute 'create trigger board_on_el after insert on pipeline.engagement_letters for each row execute function pipeline.board_on_el()';
  end if;
  if to_regclass('pipeline.solicitor_intros') is not null then
    execute 'drop trigger if exists board_on_legals on pipeline.solicitor_intros';
    execute 'create trigger board_on_legals after insert on pipeline.solicitor_intros for each row execute function pipeline.board_on_legals()';
  end if;
end $$;

create or replace function public.meta_lead_notify_claim(p_limit int default 4)
returns table (
  id uuid, lead_id uuid, is_test boolean, lease_id uuid, payload jsonb, sheet_state text
)
language plpgsql
security definer
set search_path = pipeline, public
as $$
begin
  if not pipeline.board_caller_ok() then
    return;
  end if;
  return query
  with due as (
    select o.id
      from pipeline.meta_lead_notify_outbox o
     where o.state = 'pending' and o.attempts < 8
     order by o.created_at, o.id
     for update skip locked
     limit greatest(1, least(coalesce(p_limit, 4), 10))
  )
  update pipeline.meta_lead_notify_outbox o
     set state = 'sending', attempts = o.attempts + 1, lease_id = gen_random_uuid(),
         lease_until = now() + interval '2 minutes', updated_at = now()
    from due
   where o.id = due.id
  returning o.id, o.lead_id, o.is_test, o.lease_id, o.payload, o.sheet_state;
end $$;

create or replace function public.meta_lead_notify_finish(
  p_id uuid,
  p_lease_id uuid,
  p_email_state text,
  p_telegram_state text,
  p_whatsapp_state text,
  p_sheet_state text,
  p_error text
) returns boolean
language plpgsql
security definer
set search_path = pipeline, public
as $$
declare
  n int;
  v_failed boolean;
  v_sent boolean;
begin
  if not pipeline.board_caller_ok() then
    return false;
  end if;
  v_failed := p_email_state = 'failed' or p_telegram_state = 'failed' or p_whatsapp_state = 'failed' or p_sheet_state = 'failed';
  v_sent := p_email_state = 'sent' or p_telegram_state = 'sent' or p_whatsapp_state = 'sent' or p_sheet_state = 'sent';
  update pipeline.meta_lead_notify_outbox o
     set email_state = coalesce(nullif(p_email_state, ''), o.email_state),
         telegram_state = coalesce(nullif(p_telegram_state, ''), o.telegram_state),
         whatsapp_state = coalesce(nullif(p_whatsapp_state, ''), o.whatsapp_state),
         sheet_state = case when o.sheet_state = 'sent' then 'sent' else coalesce(nullif(p_sheet_state, ''), o.sheet_state) end,
         state = case
           when v_failed and v_sent then 'partial'
           when v_failed then 'failed'
           when v_sent then 'sent'
           else 'sent'
         end,
         last_error = nullif(left(coalesce(p_error, ''), 200), ''),
         lease_id = null,
         lease_until = null,
         updated_at = now()
   where o.id = p_id and o.lease_id = p_lease_id and o.state = 'sending';
  get diagnostics n = row_count;
  return n = 1;
end $$;

revoke all on function public.meta_lead_notify_claim(int) from public, anon, authenticated;
revoke all on function public.meta_lead_notify_finish(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.meta_lead_notify_claim(int) to service_role;
grant execute on function public.meta_lead_notify_finish(uuid, uuid, text, text, text, text, text) to service_role;

comment on table pipeline.board_placements is
  'Desk stage for a lead or register case. manual=true means a person dragged or moved the card and automatic milestones must not override it.';

comment on table pipeline.meta_lead_notify_outbox is
  'One row per new Meta instant-form lead. The Vercel worker drains it when META_LEAD_NOTIFY=true. Historical leads are not copied in.';
