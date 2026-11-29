-- Fact-find "forgotten my code" recovery. NOT APPLIED.
-- Apply this on production (vgflcrfaudrvrdmxjdtl) before the feature can send or open a link.
-- Apply it on the preview project too if preview should exercise the same path.
-- Creates one new table and five functions. It does not change existing rows while it runs.
-- factfind_recover_commit and factfind_recover_open, called later by the API,
-- update only resume_hash on a partial draft so the previous resume code stops working.
-- Tokens are stored as SHA-256 hashes. The table has no raw token or resume code.

begin;

create table if not exists pipeline.factfind_recovery_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  lead_id uuid not null,
  previous_hash text not null check (previous_hash ~ '^[0-9a-f]{64}$'),
  resume_hash text not null check (resume_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists factfind_recovery_tokens_lead
  on pipeline.factfind_recovery_tokens (lead_id)
  where used_at is null;

alter table pipeline.factfind_recovery_tokens enable row level security;
alter table pipeline.factfind_recovery_tokens force row level security;
revoke all on pipeline.factfind_recovery_tokens from public, anon, authenticated;

create or replace function public.factfind_recover_match(p_email text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(regexp_replace(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '^(44|0)', ''), '');
  v_id uuid;
  v_hash text;
begin
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    v_email := null;
  end if;
  if v_phone is not null and v_phone !~ '^7[0-9]{9}$' then
    v_phone := null;
  end if;
  if v_email is null and v_phone is null then
    return jsonb_build_object('found', false);
  end if;
  select l.id, l.resume_hash into v_id, v_hash
    from pipeline.web_leads l
   where l.form_stage = 'partial'
     and (v_email is null or l.email_norm = v_email)
     and (v_phone is null or l.phone_norm = v_phone)
   order by l.updated_at desc
   limit 1;
  if v_id is null then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object('found', true, 'lead_id', v_id, 'resume_hash', v_hash);
end $$;

create or replace function public.factfind_recover_hold(
  p_lead_id uuid,
  p_previous_hash text,
  p_resume_hash text,
  p_token_hash text,
  p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_previous_hash !~ '^[0-9a-f]{64}$' or p_resume_hash !~ '^[0-9a-f]{64}$' or p_token_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  if p_expires_at is null or p_expires_at > now() + interval '40 minutes' or p_expires_at <= now() then
    return false;
  end if;
  if not exists (
    select 1 from pipeline.web_leads l
     where l.id = p_lead_id and l.form_stage = 'partial' and l.resume_hash = p_previous_hash
  ) then
    return false;
  end if;
  insert into pipeline.factfind_recovery_tokens (token_hash, lead_id, previous_hash, resume_hash, expires_at)
  values (p_token_hash, p_lead_id, p_previous_hash, p_resume_hash, p_expires_at)
  on conflict (token_hash) do nothing;
  return found;
end $$;

create or replace function public.factfind_recover_commit(p_token_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v pipeline.factfind_recovery_tokens%rowtype;
  v_updated int;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  select * into v from pipeline.factfind_recovery_tokens where token_hash = p_token_hash for update;
  if not found or v.used_at is not null or v.expires_at <= now() then return false; end if;
  if exists (
    select 1 from pipeline.web_leads l
     where l.id = v.lead_id and l.form_stage = 'partial' and l.resume_hash = v.resume_hash
  ) then
    v_updated := 1;
  else
    update pipeline.web_leads l
       set resume_hash = v.resume_hash
     where l.id = v.lead_id and l.form_stage = 'partial' and l.resume_hash = v.previous_hash;
    get diagnostics v_updated = row_count;
  end if;
  if v_updated <> 1 then return false; end if;
  update pipeline.factfind_recovery_tokens t
     set used_at = now()
   where t.lead_id = v.lead_id and t.token_hash <> p_token_hash and t.used_at is null;
  return true;
end $$;

create or replace function public.factfind_recover_drop(p_token_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    delete from pipeline.factfind_recovery_tokens
     where token_hash = p_token_hash and used_at is null;
  end if;
end $$;

create or replace function public.factfind_recover_open(p_token_hash text, p_replacement_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v pipeline.factfind_recovery_tokens%rowtype;
  v_reference text;
  v_step smallint;
  v_answers jsonb;
  v_saved timestamptz;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_replacement_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false);
  end if;
  select * into v from pipeline.factfind_recovery_tokens where token_hash = p_token_hash for update;
  if not found or v.used_at is not null or v.expires_at <= now() then
    return jsonb_build_object('ok', false);
  end if;
  update pipeline.factfind_recovery_tokens set used_at = now() where token_hash = p_token_hash;
  update pipeline.web_leads l
     set resume_hash = p_replacement_hash
   where l.id = v.lead_id
     and l.form_stage = 'partial'
     and l.resume_hash in (v.previous_hash, v.resume_hash)
   returning l.reference, l.form_step, l.answers, l.updated_at
   into v_reference, v_step, v_answers, v_saved;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'reference', v_reference,
    'status', 'draft',
    'step', v_step,
    'answers', coalesce(v_answers, '{}'::jsonb),
    'saved_at', v_saved
  );
end $$;

revoke all on function public.factfind_recover_match(text, text) from public, anon, authenticated;
revoke all on function public.factfind_recover_hold(uuid, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.factfind_recover_commit(text) from public, anon, authenticated;
revoke all on function public.factfind_recover_drop(text) from public, anon, authenticated;
revoke all on function public.factfind_recover_open(text, text) from public, anon, authenticated;

grant execute on function public.factfind_recover_match(text, text) to service_role;
grant execute on function public.factfind_recover_hold(uuid, text, text, text, timestamptz) to service_role;
grant execute on function public.factfind_recover_commit(text) to service_role;
grant execute on function public.factfind_recover_drop(text) to service_role;
grant execute on function public.factfind_recover_open(text, text) to service_role;

commit;
