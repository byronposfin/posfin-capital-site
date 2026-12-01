-- WhatsApp fact-find conversations. Additive only.
-- Draft answers still go through public.web_lead_save into pipeline.web_leads.
-- Cases and tasks stay on pipeline.case_register and pipeline.tasks.

create table if not exists pipeline.wa_conversations (
  id uuid primary key default gen_random_uuid(),
  wa_id text not null,
  token text not null,
  token_hash text not null,
  slug text not null default 'lead',
  state jsonb not null default '{}'::jsonb,
  message_ids text[] not null default '{}'::text[],
  reference text,
  resume_hash text,
  lead_id uuid references pipeline.web_leads(id) on delete set null,
  case_id uuid references pipeline.case_register(id) on delete set null,
  suggested text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wa_conversations_token_hash_check check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint wa_conversations_state_object check (jsonb_typeof(state) = 'object')
);

create unique index if not exists wa_conversations_wa_id_uidx on pipeline.wa_conversations (wa_id);
create unique index if not exists wa_conversations_token_hash_uidx on pipeline.wa_conversations (token_hash);

alter table pipeline.wa_conversations enable row level security;
revoke all on pipeline.wa_conversations from public, anon, authenticated;
grant select, insert, update on pipeline.wa_conversations to service_role;

notify pgrst, 'reload schema';
