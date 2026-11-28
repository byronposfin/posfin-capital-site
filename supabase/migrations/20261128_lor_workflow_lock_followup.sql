-- The first lock migration labelled every existing report draft and kept a
-- shared hash and file path across draft and built. A generated report then
-- could not gain a built row, so it could not be approved. Draft and built
-- may share a file. Two built rows still cannot.

drop index if exists pipeline.lor_versions_lead_hash;
create unique index lor_versions_lead_hash
  on pipeline.lor_versions (lead_id, input_hash)
  where status = 'built';

drop index if exists pipeline.lor_versions_path;
drop index if exists pipeline.lor_versions_path_draft;
drop index if exists pipeline.lor_versions_path_built;
create unique index lor_versions_path_draft
  on pipeline.lor_versions (storage_path)
  where status = 'draft';
create unique index lor_versions_path_built
  on pipeline.lor_versions (storage_path)
  where status = 'built';

insert into pipeline.lor_versions (
  lead_id, enrichment_id, reference, version_no, input_hash, title, snapshot,
  diff_summary, flags, storage_bucket, storage_path, pdf_sha256,
  case_key, source_table, source_id, status
)
select
  src.lead_id, src.enrichment_id, src.reference, src.version_no + 1, src.input_hash, src.title, src.snapshot,
  '[]'::jsonb,
  coalesce(src.flags, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('id', 'promoted_from_draft')),
  src.storage_bucket, src.storage_path, src.pdf_sha256,
  src.case_key, src.source_table, src.source_id, 'built'
from pipeline.lor_versions src
where src.status = 'draft'
  and src.pdf_sha256 is not null
  and not exists (
    select 1 from pipeline.lor_versions newer
    where newer.case_key = src.case_key
      and newer.version_no > src.version_no
  );
