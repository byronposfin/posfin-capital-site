import { canonicalStage } from './pipeline-board.js';

const MAIN = 'https://vgflcrfaudrvrdmxjdtl.supabase.co';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function headers(key, profile) {
  const out = { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' };
  if (profile) out['Accept-Profile'] = profile;
  return out;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function missingSchema(response, body) {
  if (!response) return false;
  if (response.status === 404) return true;
  const text = typeof body === 'string' ? body : JSON.stringify(body || {});
  return response.status === 400 && /PGRST|schema cache|does not exist|board_placements|stage_history|lead_case_links|case_register/i.test(text);
}

async function getTable(cfg, fetcher, path) {
  const response = await fetcher(`${cfg.url}/rest/v1/${path}`, { headers: headers(cfg.key, 'pipeline') });
  const body = await readJson(response);
  if (!response.ok) return { rows: [], schemaReady: !missingSchema(response, body), status: response.status };
  return { rows: Array.isArray(body) ? body : [], schemaReady: true, status: response.status };
}

export function leadUuid(card) {
  const id = String(card && card.id || '');
  const raw = id.startsWith('lead:') ? id.slice(5) : '';
  return UUID.test(raw) ? raw : null;
}

export function caseRefOf(card) {
  const ref = String(card && card.caseRef || '').trim();
  if (ref) return ref;
  const id = String(card && card.id || '');
  return id.startsWith('case:') ? id.slice(5) : '';
}

export async function fetchRegisterCases(cfg, fetcher = fetch) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { rows: [], schemaReady: false };
  const wide = 'case_register?select=case_ref,case_label,stage,status,owner,owner_label,next_action_summary,email,phone,created_at,loan_amount&limit=500';
  const first = await getTable(cfg, fetcher, wide);
  if (first.status === 200) return first;
  const narrow = await getTable(cfg, fetcher, 'case_register?select=case_ref,case_label,created_at&limit=500');
  if (narrow.status === 200) return narrow;
  return first.schemaReady === false ? first : narrow;
}

export async function fetchPlacements(cfg, fetcher = fetch) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { rows: [], schemaReady: false };
  return getTable(cfg, fetcher, 'board_placements?select=card_key,stage,manual,owner,updated_by,updated_at&limit=2000');
}

export async function fetchStageHistory(cfg, fetcher = fetch) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { rows: [], schemaReady: false };
  return getTable(cfg, fetcher, 'stage_history?select=card_key,from_stage,to_stage,moved_by,moved_at,source,milestone,note&order=moved_at.asc&limit=2000');
}

export async function fetchLeadLinks(cfg, fetcher = fetch) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { rows: [], schemaReady: false };
  return getTable(cfg, fetcher, 'lead_case_links?select=lead_id,case_ref,match_on,is_test&limit=2000');
}

export async function saveBoardMove(cfg, fetcher, move) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { ok: false, reason: 'missing_key' };
  const response = await fetcher(`${cfg.url}/rest/v1/rpc/record_board_move`, {
    method: 'POST',
    headers: { ...headers(cfg.key), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_card_key: move.cardKey,
      p_lead_id: move.leadId || null,
      p_case_ref: move.caseRef || null,
      p_to: canonicalStage(move.to),
      p_actor: move.actor,
      p_source: 'manual',
      p_milestone: null,
      p_note: move.note || '',
      p_owner: move.owner || null,
    }),
  });
  const body = await readJson(response);
  if (!response.ok) return { ok: false, reason: missingSchema(response, body) ? 'schema_pending' : `write_failed_${response.status}` };
  if (!body || body.ok !== true) return { ok: false, reason: 'write_rejected' };
  return { ok: true, applied: body.applied !== false, reason: body.reason || '' };
}

export async function saveBoardMilestone(cfg, fetcher, event) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { ok: false, reason: 'missing_key' };
  const response = await fetcher(`${cfg.url}/rest/v1/rpc/record_board_milestone`, {
    method: 'POST',
    headers: { ...headers(cfg.key), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_card_key: event.cardKey,
      p_lead_id: event.leadId || null,
      p_case_ref: event.caseRef || null,
      p_milestone: event.milestone,
      p_actor: event.actor || 'system',
      p_note: event.note || '',
    }),
  });
  const body = await readJson(response);
  if (!response.ok) return { ok: false, reason: missingSchema(response, body) ? 'schema_pending' : `write_failed_${response.status}` };
  if (!body || body.ok !== true) return { ok: false, reason: body && body.reason ? body.reason : 'write_rejected' };
  return { ok: true, applied: body.applied !== false, stage: body.stage || '', reason: body.reason || '' };
}

const LEAD_SELECT = 'id,full_name,email,phone,status,source,loan_amount_band,raw_answers,contact_hold_reason,created_at';

export async function fetchFactFindRecord(cfg, fetcher, cardKey) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return null;
  const key = String(cardKey || '');
  if (key.startsWith('lead:')) {
    const id = key.slice(5);
    if (!UUID.test(id)) return null;
    const response = await fetcher(`${cfg.url}/rest/v1/leads?id=eq.${encodeURIComponent(id)}&select=${LEAD_SELECT}`, {
      headers: headers(cfg.key),
    });
    const rows = await readJson(response);
    return response.ok && Array.isArray(rows) ? rows[0] || null : null;
  }
  if (key.startsWith('case:')) {
    const ref = key.slice(5);
    const response = await fetcher(`${cfg.url}/rest/v1/web_leads?reference=eq.${encodeURIComponent(ref)}&select=id,reference,full_name,email,phone,answers,is_test,loan_amount,property_value,purpose&limit=1`, {
      headers: headers(cfg.key, 'pipeline'),
    });
    const rows = await readJson(response);
    if (response.ok && Array.isArray(rows) && rows[0]) return rows[0];
    return { case_ref: ref, case_label: ref };
  }
  return null;
}
