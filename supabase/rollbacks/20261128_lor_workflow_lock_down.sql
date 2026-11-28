-- Reverses 20261128_lor_workflow_lock.sql.
-- Draft and built report rows stay. Approval and release copies are removed
-- so the original unique path and hash can be restored.
-- Run only when Byron asks to remove the lock.

drop trigger if exists solicitor_intros_require_lor on pipeline.solicitor_intros;
drop trigger if exists engagement_letters_require_lor on pipeline.engagement_letters;
drop trigger if exists placed_cases_require_lor on public.placed_cases;
drop trigger if exists lizzie_placement_require_lor on public.lizzie_placement_dispatches;
drop trigger if exists placements_require_lor on public.placements;
drop trigger if exists portal_placements_require_lor on pipeline.portal_placements;
drop trigger if exists placement_attempts_require_lor on pipeline.placement_attempts;
drop trigger if exists voice_cases_pre_lor on public.compliance_voice_cases;
drop trigger if exists router_cases_pre_lor on public.router_cases;
drop trigger if exists case_register_pre_lor on pipeline.case_register;
drop trigger if exists leads_pre_lor on public.leads;
drop trigger if exists web_leads_pre_lor_address on pipeline.web_leads;
drop trigger if exists leads_pre_lor_address on public.leads;
drop trigger if exists web_leads_pre_lor on pipeline.web_leads;
drop trigger if exists lor_versions_no_delete on pipeline.lor_versions;

drop table if exists pipeline.solicitor_intros;
drop table if exists pipeline.engagement_letters;

drop function if exists pipeline.append_lor_status(text, text, text, text, text, timestamptz);
drop function if exists pipeline.claim_property_enrichment(integer, uuid);
drop function if exists pipeline.claim_property_enrichment(integer);
drop function if exists pipeline.lor_require_released();
drop function if exists pipeline.assert_lor_released(text);
drop function if exists pipeline.lor_released_for_ref(text);
drop function if exists pipeline.lor_released(text);
drop function if exists pipeline.ensure_pre_lor();
drop function if exists pipeline.lor_append_address_draft(text, text, text, uuid, text, text, text);
drop function if exists pipeline.lor_insert_draft(text, text, text, uuid, text, text, text);
drop function if exists pipeline.lor_no_delete();
drop function if exists pipeline.lor_actor(text);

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

delete from pipeline.lor_versions where status in ('approved', 'released');
drop index if exists pipeline.lor_versions_lead_hash;
drop index if exists pipeline.lor_versions_path;
drop index if exists pipeline.lor_versions_path_draft;
drop index if exists pipeline.lor_versions_path_built;
alter table pipeline.lor_versions
  add constraint lor_versions_lead_hash unique (lead_id, input_hash);
alter table pipeline.lor_versions
  add constraint lor_versions_path unique (storage_path);
drop index if exists pipeline.lor_versions_case_version;
alter table pipeline.lor_versions drop constraint if exists lor_versions_status_check;
alter table pipeline.lor_versions drop column if exists approved_at;
alter table pipeline.lor_versions drop column if exists approver;
alter table pipeline.lor_versions drop column if exists status;
alter table pipeline.lor_versions drop column if exists source_id;
alter table pipeline.lor_versions drop column if exists source_table;
alter table pipeline.lor_versions drop column if exists case_key;
