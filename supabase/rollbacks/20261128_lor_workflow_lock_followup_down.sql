-- Reverses 20261128_lor_workflow_lock_followup.sql.
-- Run this before 20261128_lor_workflow_lock_down.sql.

drop trigger if exists lor_versions_no_delete on pipeline.lor_versions;
delete from pipeline.lor_versions
where status = 'built'
  and flags @> '[{"id":"promoted_from_draft"}]'::jsonb;
create trigger lor_versions_no_delete
  before delete on pipeline.lor_versions
  for each row execute function pipeline.lor_no_delete();

drop index if exists pipeline.lor_versions_lead_hash;
drop index if exists pipeline.lor_versions_path_draft;
drop index if exists pipeline.lor_versions_path_built;
create unique index lor_versions_lead_hash
  on pipeline.lor_versions (lead_id, input_hash)
  where status in ('draft', 'built');
create unique index lor_versions_path
  on pipeline.lor_versions (storage_path)
  where status in ('draft', 'built');
