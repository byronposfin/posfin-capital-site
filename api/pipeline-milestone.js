// Records a case milestone on the deal-flow board.
// A manual drag already on the card is left where the person put it.
//
// POST /api/pipeline-milestone
// Authorization: Bearer $PIPELINE_MILESTONE_SECRET   (32+ characters)
// or a signed-in staff cookie.
//
// Body: { "milestone": "el_signed", "case_ref": "PC-001", "note": "Signed copy filed" }
// milestone is one of:
// fact_find_completed, lor_built, lor_sent, terms_received,
// el_sent, el_signed, valuation_booked, valuation_done,
// legals_instructed, completion
//
// lead_id may be sent instead of case_ref. card may be sent as lead:<id> or case:<ref>.

import crypto from 'node:crypto';
import { readCookie, sendJson, setPrivate } from '../lib/case-http.js';
import { sessionAllows } from '../lib/cockpit-store.js';
import { stageForMilestone } from '../lib/pipeline-board.js';
import { saveBoardMilestone } from '../lib/pipeline-store.js';
import { pipelineConfig } from './staff-pipeline.js';

function sameSecret(actual, expected) {
  const left = Buffer.from(String(actual || ''));
  const right = Buffer.from(String(expected || ''));
  if (right.length < 32 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export default async function handler(req, res) {
  setPrivate(res);
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
  const env = process.env;
  const header = String(req.headers.authorization || req.headers.Authorization || '').replace(/^Bearer /, '');
  const session = readCookie(req, 'pf_staff');
  const secretOk = sameSecret(header, env.PIPELINE_MILESTONE_SECRET);
  const staffOk = !!(session && await sessionAllows(session, { env }));
  if (!secretOk && !staffOk) return sendJson(res, 401, { ok: false, error: 'Not signed in' });
  const body = await readBody(req);
  const mapped = stageForMilestone(body.milestone);
  if (!mapped) return sendJson(res, 400, { ok: false, error: 'Unknown milestone' });
  const caseRef = String(body.case_ref || body.caseRef || '').trim();
  const leadId = String(body.lead_id || body.leadId || '').trim();
  const cardKey = String(body.card || (caseRef ? `case:${caseRef}` : (leadId ? `lead:${leadId}` : ''))).trim();
  if (!cardKey) return sendJson(res, 400, { ok: false, error: 'A case reference or lead id is required' });
  const actor = String(body.actor || 'system').replace(/[^\w .'-]/g, '').slice(0, 80) || 'system';
  const saved = await saveBoardMilestone(pipelineConfig(env), globalThis.fetch, {
    cardKey,
    leadId: /^[0-9a-f-]{36}$/i.test(leadId) ? leadId : null,
    caseRef: caseRef || (cardKey.startsWith('case:') ? cardKey.slice(5) : null),
    milestone: mapped.milestone,
    actor,
    note: String(body.note || mapped.label).slice(0, 500),
  });
  if (!saved.ok && saved.reason === 'schema_pending') {
    return sendJson(res, 503, { ok: false, error: 'The board tables are not on the database yet' });
  }
  if (!saved.ok) return sendJson(res, 502, { ok: false, error: 'The milestone was not saved' });
  return sendJson(res, 200, { ok: true, applied: saved.applied, stage: saved.stage, reason: saved.reason || '' });
}
