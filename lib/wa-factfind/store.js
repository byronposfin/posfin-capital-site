// CRM writes for a WhatsApp fact find. Drafts use the same web_lead_save RPC
// as the website. Cases and tasks use the existing pipeline tables.
import crypto from 'node:crypto';
import { validate } from '../ff-schema.js';
import { blankState, outstanding, regulatedAnswers } from './engine.js';
import { hashToken, nameSlug, newToken } from './links.js';

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function publishable(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const parts = String(key).split('.');
  if (parts.length !== 3) return false;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon'; }
  catch { return false; }
}

export function crmConfig(env = process.env, fetcher = fetch) {
  const url = String(env.FF_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anon = String(env.FF_SUPABASE_KEY || '').trim();
  const service = String(env.SUPABASE_SERVICE_ROLE_KEY || env.FF_ALERT_SERVICE_KEY || '').trim();
  const local = !env.VERCEL && /^http:\/\/127\.0\.0\.1:\d+$/.test(url);
  const urlOk = local || /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url);
  return {
    urlOk,
    url,
    anon: urlOk && publishable(anon) ? anon : '',
    service: urlOk && service && !publishable(service) ? service : '',
    testRun: env.FF_TEST_RUN === 'true' && env.VERCEL_ENV !== 'production',
    fetcher,
  };
}

function serviceHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Accept-Profile': 'pipeline',
    'Content-Profile': 'pipeline',
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

function code(n) {
  return Array.from(crypto.randomBytes(n), (b) => ALPH[b % 32]).join('');
}

export function newConversation(waId, env = {}) {
  const token = newToken();
  const test = env.FF_TEST_RUN === 'true' && env.VERCEL_ENV !== 'production';
  const resumeCode = `${code(4)}${code(4)}${code(4)}`;
  return {
    waId: String(waId),
    token,
    tokenHash: hashToken(token),
    slug: 'lead',
    state: blankState(),
    messageIds: [],
    reference: `${test ? 'TEST-WEB-' : 'POSFIN-WEB-'}${code(6)}`,
    resumeHash: crypto.createHash('sha256').update(resumeCode).digest('hex'),
    leadId: '',
    caseId: '',
    suggested: '',
  };
}

function rowToSession(row) {
  if (!row) return null;
  const state = row.state && typeof row.state === 'object' ? { ...blankState(), ...row.state, answers: { ...(row.state.answers || {}) } } : blankState();
  return {
    id: row.id,
    waId: row.wa_id,
    token: row.token,
    tokenHash: row.token_hash,
    slug: row.slug,
    state,
    messageIds: Array.isArray(row.message_ids) ? row.message_ids : [],
    reference: row.reference || '',
    resumeHash: row.resume_hash || '',
    leadId: row.lead_id || '',
    caseId: row.case_id || '',
    suggested: row.suggested || '',
  };
}

function sessionRow(session) {
  const slug = session.state?.linkSent && session.state.slug ? session.state.slug : (session.slug || nameSlug(session.state?.answers?.full_name));
  return {
    wa_id: session.waId,
    token: session.token,
    token_hash: session.tokenHash,
    slug,
    state: session.state || blankState(),
    message_ids: (session.messageIds || []).slice(-200),
    reference: session.reference || null,
    resume_hash: session.resumeHash || null,
    lead_id: session.leadId || null,
    case_id: session.caseId || null,
    suggested: String(session.suggested || '').slice(0, 4000),
    updated_at: new Date().toISOString(),
  };
}

export async function loadByWa(cfg, waId) {
  if (!cfg.service) return { ok: false, error: 'not_configured' };
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/wa_conversations?wa_id=eq.${encodeURIComponent(waId)}&select=*`, { headers: serviceHeaders(cfg.service) });
  if (!response.ok) return { ok: false, error: 'crm_failed' };
  const rows = await readJson(response);
  return { ok: true, session: rowToSession(Array.isArray(rows) ? rows[0] : null) };
}

export async function loadByHash(cfg, tokenHash) {
  if (!cfg.service || !/^[0-9a-f]{64}$/.test(tokenHash)) return { ok: false, error: 'not_configured' };
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/wa_conversations?token_hash=eq.${tokenHash}&select=*`, { headers: serviceHeaders(cfg.service) });
  if (!response.ok) return { ok: false, error: 'crm_failed' };
  const rows = await readJson(response);
  return { ok: true, session: rowToSession(Array.isArray(rows) ? rows[0] : null) };
}

export async function saveConversation(cfg, session) {
  if (!cfg.service) return { ok: false, error: 'not_configured' };
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/wa_conversations?on_conflict=wa_id`, {
    method: 'POST',
    headers: serviceHeaders(cfg.service, { Prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify(sessionRow(session)),
  });
  if (!response.ok) return { ok: false, error: 'crm_failed' };
  const rows = await readJson(response);
  const saved = rowToSession(Array.isArray(rows) ? rows[0] : null);
  if (saved) saved.token = session.token;
  return { ok: true, session: saved || session };
}

function stepOf(answers) {
  let step = 1;
  if (answers.full_name && answers.phone) step = 2;
  if (answers.security_postcode && answers.property_value) step = 3;
  if (answers.loan_amount) step = 4;
  if (answers.first_charge_status || answers.contact_consent === true || answers.contact_consent === false) step = 5;
  return step;
}

export async function saveLead(cfg, session) {
  if (!cfg.anon || !session.resumeHash || !session.reference) return { ok: false, error: 'not_configured' };
  const parsed = validate(session.state?.answers || {}, false, false);
  if (parsed.errors && parsed.errors._) return { ok: false, error: 'bad_answers' };
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/rpc/web_lead_save`, {
    method: 'POST',
    headers: { apikey: cfg.anon, Authorization: `Bearer ${cfg.anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_resume_hash: session.resumeHash,
      p_reference: session.reference,
      p_step: stepOf(parsed.clean),
      p_answers: parsed.clean,
      p_meta: {
        source: 'whatsapp_658',
        utm_source: 'facebook',
        utm_medium: 'whatsapp',
        landing_path: '/whatsapp-658',
        form_version: 'wa-factfind-v1',
        consent_version: 'uk-consent-v3-2026-11-28',
      },
    }),
  });
  if (!response.ok) return { ok: false, error: 'lead_failed' };
  if (!cfg.service) return { ok: true, session };
  const found = await cfg.fetcher(`${cfg.url}/rest/v1/web_leads?resume_hash=eq.${session.resumeHash}&select=id,reference`, { headers: serviceHeaders(cfg.service) });
  if (!found.ok) return { ok: true, session };
  const rows = await readJson(found);
  const lead = Array.isArray(rows) ? rows[0] : null;
  if (!lead) return { ok: true, session };
  return { ok: true, session: { ...session, leadId: lead.id, reference: lead.reference || session.reference } };
}

function district(postcode) {
  const match = String(postcode || '').toUpperCase().match(/^([A-Z]{1,2}\d[A-Z\d]?)/);
  return match ? match[1] : null;
}

export async function ensureCase(cfg, session) {
  if (!cfg.service) return { ok: false, error: 'not_configured', session };
  const name = session.state?.answers?.full_name;
  if (!name) return { ok: true, session };
  if (session.caseId) return { ok: true, session };
  const answers = session.state.answers || {};
  const body = {
    case_ref: `WA${code(8)}`,
    case_label: String(name).slice(0, 160),
    origin_source: 'facebook_ad',
    origin_detail: 'click_to_whatsapp',
    deal_type: 'other',
    status: 'lead',
    stage: 'factfind',
    priority: session.state.hotAlerted ? 'p1' : 'p3',
    is_regulated: regulatedAnswers(answers),
    security_postcode_district: district(answers.security_postcode),
    valuation_figure: Number(answers.property_value) || null,
    net_loan: Number(answers.loan_amount) || null,
    external_refs: { channel: 'whatsapp_658', reference: session.reference || null },
  };
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/case_register`, {
    method: 'POST',
    headers: serviceHeaders(cfg.service, { Prefer: 'return=representation' }),
    body: JSON.stringify(body),
  });
  if (!response.ok) return { ok: false, error: 'case_failed', session };
  const rows = await readJson(response);
  const created = Array.isArray(rows) ? rows[0] : null;
  if (!created) return { ok: false, error: 'case_failed', session };
  const next = { ...session, caseId: created.id };
  if (next.leadId) {
    await cfg.fetcher(`${cfg.url}/rest/v1/web_leads?id=eq.${next.leadId}`, {
      method: 'PATCH',
      headers: serviceHeaders(cfg.service, { Prefer: 'return=minimal' }),
      body: JSON.stringify({ case_id: created.id }),
    });
  }
  const gaps = outstanding(answers);
  const known = Object.keys(answers).filter((key) => answers[key] != null && answers[key] !== '').length;
  const pct = Math.max(0, Math.min(100, Math.round((known / (known + gaps.length || 1)) * 100)));
  await cfg.fetcher(`${cfg.url}/rest/v1/factfind_sessions`, {
    method: 'POST',
    headers: serviceHeaders(cfg.service, { Prefer: 'return=minimal' }),
    body: JSON.stringify({
      case_id: created.id,
      form_version: 'wa-factfind-v1',
      status: 'in_progress',
      started_at: new Date().toISOString(),
      completeness_pct: pct,
      open_gap_keys: gaps,
      external_system: 'other',
      external_ref: next.reference || next.waId,
    }),
  });
  return { ok: true, session: next };
}

export async function ensureTask(cfg, session, task) {
  if (!cfg.service || !task?.source_ref) return { ok: false, error: 'not_configured' };
  const existing = await cfg.fetcher(`${cfg.url}/rest/v1/tasks?source_ref=eq.${encodeURIComponent(task.source_ref)}&select=id`, { headers: serviceHeaders(cfg.service) });
  if (existing.ok) {
    const rows = await readJson(existing);
    if (Array.isArray(rows) && rows.length) return { ok: true, created: false, id: rows[0].id };
  }
  const response = await cfg.fetcher(`${cfg.url}/rest/v1/tasks`, {
    method: 'POST',
    headers: serviceHeaders(cfg.service, { Prefer: 'return=representation' }),
    body: JSON.stringify({
      case_id: session.caseId || null,
      title: task.title,
      detail: task.detail,
      owner_label: task.owner_label || 'Byron',
      owner_of_next_move: task.owner_of_next_move || 'posfin',
      status: task.status || 'open',
      priority: task.priority || 'p3',
      needs_byron_approval: task.needs_byron_approval === true,
      source_ref: task.source_ref,
    }),
  });
  if (!response.ok) return { ok: false, error: 'task_failed' };
  const rows = await readJson(response);
  return { ok: true, created: true, id: Array.isArray(rows) && rows[0] ? rows[0].id : '' };
}
