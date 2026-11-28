// Staff release of one Lending Options Report. The signed URL lasts 15 minutes
// and is returned only to the signed-in member of staff.
import { staffActorFromToken, supabaseAccessToken } from '../lib/staff-auth.js';
import { releaseLorVersion } from '../lib/property-enrichment-job.js';

export const maxDuration = 30;
const CALLS = new Set(['Byron', 'Chris', 'Lizzie']);

function accessToken(req) {
  const header = String(req.headers?.authorization || '').replace(/^Bearer /, '').trim();
  if (header.startsWith('sb1.')) return supabaseAccessToken(header);
  const cookie = String(req.headers?.cookie || '');
  const match = cookie.match(/(?:^|;\s*)pf_staff=([^;]+)/);
  const session = match ? decodeURIComponent(match[1]) : '';
  return session.startsWith('sb1.') ? supabaseAccessToken(session) : header;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  if (req.method !== 'POST') return send(405, { ok: false, error: 'method' });
  const actor = await staffActorFromToken(accessToken(req));
  if (!actor.ok) return send(401, { ok: false, error: 'signin' });
  const body = await readBody(req);
  const callWith = CALLS.has(body.call_with) ? body.call_with : '';
  const result = await releaseLorVersion({
    versionId: body.version_id,
    callWith,
    callScheduledAt: body.call_scheduled_at,
    releasedBy: actor.seat?.name || actor.email,
    env: process.env,
  });
  return send(result.ok ? 200 : 400, result.ok ? { ok: true, expires_in: result.expires_in, url: result.url, version_no: result.version_no } : { ok: false, error: result.error });
}
