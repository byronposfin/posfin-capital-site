-- Property enrichment and versioned Lending Options Reports.
-- Written by the service role after a fact-find address save.
-- No anon or authenticated grants, and no policies, so the Data API
-- cannot read these rows with the publishable key. Service role bypasses RLS.
-- Report versions are insert-only. A later update may set the release columns
-- and must not change the stored report.

create table if not exists pipeline.property_enrichment (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references pipeline.web_leads(id) on delete cascade,
  reference text,
  address_key text not null,
  match_hash text,
  subject jsonb not null default '{}'::jsonb,
  avm jsonb,
  comps jsonb,
  sources jsonb not null default '{}'::jsonb,
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'pending',
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_enrichment_lead_address unique (lead_id, address_key),
  constraint property_enrichment_status check (status in ('pending', 'running', 'complete', 'failed'))
);

create index if not exists property_enrichment_lead_idx
  on pipeline.property_enrichment (lead_id, updated_at desc);

create index if not exists property_enrichment_open_idx
  on pipeline.property_enrichment (updated_at)
  where status in ('pending', 'running');

create table if not exists pipeline.lor_versions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references pipeline.web_leads(id) on delete cascade,
  enrichment_id uuid references pipeline.property_enrichment(id) on delete set null,
  reference text,
  version_no integer not null,
  input_hash text not null,
  title text not null default 'Lending Options Report',
  snapshot jsonb not null,
  diff_summary jsonb not null default '[]'::jsonb,
  flags jsonb not null default '[]'::jsonb,
  storage_bucket text not null default 'lor-reports',
  storage_path text not null,
  pdf_sha256 text,
  created_at timestamptz not null default now(),
  lor_released_at timestamptz,
  released_by text,
  call_scheduled_at timestamptz,
  call_with text,
  constraint lor_versions_lead_version unique (lead_id, version_no),
  constraint lor_versions_lead_hash unique (lead_id, input_hash),
  constraint lor_versions_path unique (storage_path),
  constraint lor_versions_version_positive check (version_no >= 1),
  constraint lor_versions_call_with check (call_with is null or call_with in ('Byron', 'Chris', 'Lizzie'))
);

create index if not exists lor_versions_lead_idx
  on pipeline.lor_versions (lead_id, version_no desc);

alter table pipeline.property_enrichment enable row level security;
alter table pipeline.property_enrichment force row level security;
alter table pipeline.lor_versions enable row level security;
alter table pipeline.lor_versions force row level security;

revoke all on table pipeline.property_enrichment from public, anon, authenticated;
revoke all on table pipeline.lor_versions from public, anon, authenticated;
grant select, insert, update on table pipeline.property_enrichment to service_role;
grant select, insert, update on table pipeline.lor_versions to service_role;

create or replace function pipeline.lor_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.lead_id is distinct from old.lead_id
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
  then
    raise exception 'lor version content is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists lor_versions_guard on pipeline.lor_versions;
create trigger lor_versions_guard
  before update on pipeline.lor_versions
  for each row execute function pipeline.lor_versions_guard();

revoke all on function pipeline.lor_versions_guard() from public, anon, authenticated;
grant execute on function pipeline.lor_versions_guard() to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lor-reports', 'lor-reports', false, 10485760, array['application/pdf']::text[])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

comment on table pipeline.property_enrichment is
  'Server-side AVM and sold comparables for a fact-find security address. Service role only.';
comment on table pipeline.lor_versions is
  'Versioned Lending Options Report PDFs. Insert-only content. Release columns are staff-set. Service role only.';
