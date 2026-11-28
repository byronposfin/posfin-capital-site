-- A save that arrives while enrichment is running records refresh_at.
-- The running job leaves the row pending when that stamp is newer than its start,
-- so the cron publishes again instead of keeping the stale snapshot.

alter table pipeline.property_enrichment
  add column if not exists refresh_at timestamptz;
