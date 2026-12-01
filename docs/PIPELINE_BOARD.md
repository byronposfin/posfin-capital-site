# Deal flow board and Meta lead alerts

This is not applied to the live Supabase project. Byron applies `supabase/migrations/20261201_pipeline_board.sql` when he is ready. Until then the board still shows leads and register cases, and a move reports that it was not saved.

## What the board does

Columns run left to right: Raw lead, Opener sent, New triage, Lizzy contacting, Fact find done / pre-LOR, LOR requested, EL issued, EL sent for signature, EL signed, then Parked and Completed.

A card can be dragged onto another column. The Move to list does the same thing. On the live board the move is written with `record_board_move`. That writes:

- `pipeline.board_placements` — the card's current stage, and `manual = true` when a person moved it
- `pipeline.stage_history` — from, to, who, when, source
- `pipeline.stage_audit` — the same facts again, for the audit trail

The demo board at `/staff/cockpit/pipeline/demo` stays in memory and does not write.

Register rows from `pipeline.case_register` are cards on the live board. A lead is linked onto a case only when exactly one case matches the email, or exactly one case matches the phone and the emails do not disagree. A test lead is never linked and never merged into a real card, even when the phone or email is the same. Test leads are flagged "Test lead". A test is a `web_factfind_test` or `fr_factfind_test` source, a name with the word test, a hold reason that says do not contact or synthetic test, or `_is_test` on the answers.

## Automatic stages

A person dragging a card always wins. Later milestones do not move that card.

Where an event already exists, a trigger records it:

| Event | Milestone | Column |
|---|---|---|
| New lead | intake | Raw lead |
| Lead status contacted | lead status | Lizzy contacting |
| Lead status call_slot_selected | lead status | New triage |
| Lead status statements received or reviewed | lead status | Fact find done |
| Lead status declined | lead status | Parked |
| Website fact find inserted into `public.leads` | fact_find_completed | Fact find done, after the Raw lead history row |
| `pipeline.lor_versions` draft or built | lor_built | Fact find done |
| `pipeline.lor_versions` approved or released | lor_sent | LOR requested |
| `pipeline.engagement_letters` insert | el_sent, or el_signed when a signed field is set | EL sent, or EL signed |
| `pipeline.solicitor_intros` insert | legals_instructed | EL signed |
| `pipeline.case_register` stage text | register stage | The matching column |

There is no table that records valuation booked, valuation done, terms received, EL signed, or completion on their own. Those are posted to the hook below. Terms received, EL sent, EL signed, valuation, legals and completion then move the card forward only.

`POST /api/pipeline-milestone`

```json
{ "milestone": "el_signed", "case_ref": "PC-001", "actor": "Byron", "note": "Signed copy filed" }
```

`milestone` is one of `fact_find_completed`, `lor_built`, `lor_sent`, `terms_received`, `el_sent`, `el_signed`, `valuation_booked`, `valuation_done`, `legals_instructed`, `completion`.

Send `Authorization: Bearer` with `PIPELINE_MILESTONE_SECRET` (at least 32 characters), or call it with a staff cookie. The handler does not print the secret.

## Fact find inside the desk

Each card links to `/staff/cockpit/pipeline/fact-find?card=...`. The page uses the fact-find demo layout: Being filled in, and Still open. Real values are shown. A test card is labelled as a test. The public `/fact-find-demo` page is unchanged.

## Meta lead alerts

A new `public.leads` row with source `meta_secured_review` is queued in `pipeline.meta_lead_notify_outbox`. Historical rows are not copied. The existing Vercel cron `/api/factfind-alert-worker` drains the queue when `META_LEAD_NOTIFY=true`.

- Email uses the same Gmail or Resend sender as website fact finds (`LEAD_EMAIL_PROVIDER`, `LEAD_EMAIL_FROM`, and `GOOGLE_SA_B64` or `GOOGLE_SERVICE_ACCOUNT_JSON`). It is sent to `byron.hill@posfincapital.com` only when that existing email config is already allowed to send.
- Telegram uses the same bot as website fact finds (`FF_ALERT_BOT_TOKEN` or `TELEGRAM_BOT_TOKEN`, and `FF_ALERT_CHAT_ID`).
- WhatsApp to Lizzy (`+447376630658`) is behind `lib/staff-whatsapp.js`. It does not send unless the WhatsApp env vars below are set. No provider is wired in production today.
- The Raw Leads sheet append runs in the same drain. It reads the header row and fills the columns it recognises. It does not append when the header row cannot be matched.

Set the sheet secret in one place only, so a lead is not appended twice. Preferred: the Vercel worker below, and leave the edge function without Google credentials. The edge function's health field `google_sheets_credentials` stays false until its own secret is set. That secret name, if Byron wants the function itself to append, is `GOOGLE_SHEETS_CREDENTIALS`.

The public `/whatsapp` redirect and `lib/contact.js` were not changed. They still point at different numbers from Lizzy's. Byron should confirm before any public number is edited. See the list at the bottom.

## Env vars and secrets

Names only. Values stay in Vercel or Supabase and are not committed.

Board reads and writes use the keys the desk already has: `PIPELINE_SUPABASE_URL` or `FF_SUPABASE_URL`, and `PIPELINE_SUPABASE_KEY` or `SUPABASE_SERVICE_ROLE_KEY`.

| Name | Where | Purpose |
|---|---|---|
| `PIPELINE_MILESTONE_SECRET` | Vercel | Bearer token for `POST /api/pipeline-milestone` |
| `META_LEAD_NOTIFY` | Vercel | `true` turns the Meta drain on. Leave unset until the migration is applied |
| `META_LEAD_ALERT_EMAIL` | Vercel | Optional. Must stay `byron.hill@posfincapital.com` |
| `META_LEADGEN_GOOGLE_SA_JSON` | Vercel | Google service-account JSON for the Raw Leads append. `GOOGLE_SA_B64` and `GOOGLE_SERVICE_ACCOUNT_JSON` are also accepted |
| `META_RAW_LEADS_SHEET_ID` | Vercel | Master CRM spreadsheet id. The Raw Leads tab is appended |
| `GOOGLE_SHEETS_CREDENTIALS` | Supabase secret on `meta-leadgen` | Only if the edge function should append instead of the worker |
| `STAFF_WHATSAPP_ENABLED` | Vercel | `true` plus a provider and token, otherwise WhatsApp stays off |
| `STAFF_WHATSAPP_PROVIDER` | Vercel | `twilio` or `meta_cloud` |
| `STAFF_WHATSAPP_TOKEN` | Vercel | Provider token |
| `STAFF_WHATSAPP_FROM` | Vercel | Twilio from number |
| `STAFF_WHATSAPP_TO` | Vercel | Defaults to `+447376630658` |
| `STAFF_WHATSAPP_ACCOUNT_SID` | Vercel | Twilio account |
| `STAFF_WHATSAPP_PHONE_NUMBER_ID` | Vercel | Meta Cloud phone number id |
| `XAI_API_KEY` or `xai_api_key` | Vercel | Both names are read. The Vercel value is stored as the lowercase name |

Website fact-find email and Telegram keep their existing names: `LEAD_ALERT_EMAIL`, `LEAD_EMAIL_PROVIDER`, `LEAD_EMAIL_FROM`, `FF_ALERT_DURABLE`, `FF_ALERT_SERVICE_KEY`, `FF_SUPABASE_URL`, `FF_ALERT_BOT_TOKEN`, `FF_ALERT_CHAT_ID`.

## Public numbers left as they are

Byron to confirm before any of these change:

- `/whatsapp` and `/wa` in `vercel.json` redirect to `+44 7398 554584`
- `lib/contact.js` publishes `+44 7365 587773`
- Staff WhatsApp alerts, once enabled, go to Lizzy on `+44 7376 630658`

## Left out

- The migration is not applied, and nothing is deployed to production.
- The deployed `meta-leadgen` edge function is not in this repo, so it was not replaced. The queue is filled by a database trigger after that function inserts the lead.
- Public contact numbers were not switched to Lizzy's number.
- No backfill of the 1,036 existing leads into the new history tables. New and updated rows are recorded after the migration is applied.
- Valuation, a signed EL, terms received, and completion still need the milestone hook until a table records them.
