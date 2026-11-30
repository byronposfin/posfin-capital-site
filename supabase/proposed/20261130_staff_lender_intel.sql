-- DO NOT APPLY.
-- Proposed only. This file is not a migration.
-- Do not run it on production, preview, a branch database, or any Supabase project
-- until Byron approves this file in writing.
--
-- Project: Posfin, ref vgflcrfaudrvrdmxjdtl.
-- Requires pipeline.staff_caller(), which is already on this project.
-- This file does not create that function and does not change staff_allowlist.
-- Additive. No deletes. No updates of lender_responses rows. No data load.
-- The separate process that appends lender_responses is unchanged: this file
-- does not revoke service_role or postgres, and it does not take grants away
-- from any role other than public, anon, and authenticated.
--
-- What this gives the website
-- pipeline.staff_lender_intel() is the only new read. It is the same pattern
-- as pipeline.staff_case_register():
--   * security definer, so the signed-in staff token can read past RLS
--   * the body raises not_allowed unless pipeline.staff_caller() returns a row
--   * execute is granted to authenticated only
-- The website calls it with the anon key and the staff user's access token.
-- It must not be called with a service_role key. The website does not have one.
--
-- Apply as the postgres role in the SQL editor, so the function owner bypasses
-- RLS. Do not set FORCE ROW LEVEL SECURITY on public.lender_responses. That
-- would make this read return no rows.
-- pipeline is already exposed on the Data API (staff_case_register uses it).
-- Leave that exposure as it is. Do not add public.lender_responses to the
-- Data API for anon.
--
-- Byron approves, in this file and nowhere else:
-- 1. Create pipeline.staff_lender_intel().
-- 2. Revoke table privileges on public.lender_responses from public, anon,
--    and authenticated. Direct REST reads and writes by those roles stop.
--    service_role keeps the grants it already has.
-- 3. Create the created_at index below.
-- 4. After it is applied, set FEATURE_LENDER_INTEL=on in Production if this
--    desk should open there. Leave it unset until then. Preview is already
--    on when the flag is unset.
--
-- To remove later, after a separate approval:
--   drop function if exists pipeline.staff_lender_intel();
--   drop index if exists public.lender_responses_created_at_idx;
-- Restoring the old anon and authenticated table grants is a separate decision.
-- Do not drop public.lender_responses.

create index if not exists lender_responses_created_at_idx
  on public.lender_responses (created_at desc);

revoke all on table public.lender_responses from public, anon, authenticated;

create or replace function pipeline.staff_lender_intel()
returns jsonb
language plpgsql
stable
security definer
set search_path = pipeline, public, auth
as $$
declare
  book jsonb;
begin
  if not exists (select 1 from pipeline.staff_caller()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'response_date', r.response_date,
        'case_name', r.case_name,
        'lender', r.lender,
        'contact', r.contact,
        'stage', r.stage,
        'category', r.category,
        'lender_statement', r.lender_statement,
        'what_it_tells_us', r.what_it_tells_us,
        'change_made', r.change_made,
        'status', r.status,
        'rule_derived', r.rule_derived,
        'created_at', r.created_at
      ) order by r.created_at desc)
      from public.lender_responses r
    ), '[]'::jsonb),
    'directory', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'website', p.website,
        'lender_type', p.lender_type,
        'broka_listing', p.broka_listing
      ) order by p.name)
      from public.placed_lenders p
    ), '[]'::jsonb)
  )
  into book;

  return book;
end
$$;

revoke all on function pipeline.staff_lender_intel() from public, anon;
grant execute on function pipeline.staff_lender_intel() to authenticated;

comment on function pipeline.staff_lender_intel() is
  'Staff-only live read of lender responses and the PLACED directory names. DO NOT APPLY until Byron says so. The website uses the staff access token, never a service key.';
