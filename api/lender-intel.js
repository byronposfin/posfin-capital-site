import { readCookie, readFields, redirect, sendHtml, setPrivate, writeStaffCookie } from '../lib/case-http.js';
import { establishSession, sessionAllows } from '../lib/cockpit-store.js';
import { lenderIntelEnabled } from '../lib/lender-intel-flag.js';
import { buildIntelView, loadLenderIntel, placedEntry } from '../lib/lender-intel.js';
import {
  renderIntelLogin, renderIntelMessage, renderIntelMissing, renderIntelPage, renderPlacedPage,
} from '../lib/lender-intel-html.js';
import { supabaseAccessToken } from '../lib/staff-auth.js';

function queryOf(req) {
  if (req.query && (req.query.placed || req.query.category || req.query.case || req.query.q)) return req.query;
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return Object.fromEntries(url.searchParams);
  } catch {
    return req.query || {};
  }
}

function placedId(value) {
  const id = String(value || '').trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : '';
}

function addCookie(res, cookie) {
  const current = res.getHeader('Set-Cookie');
  const list = !current ? [] : Array.isArray(current) ? current.slice() : [String(current)];
  list.push(cookie);
  res.setHeader('Set-Cookie', list);
}

function rememberVisit(res, req, iso) {
  const secure = req.headers?.['x-forwarded-proto'] === 'https' || !!process.env.VERCEL;
  const bits = [`pf_lender_seen=${encodeURIComponent(iso)}`, 'HttpOnly', 'Path=/staff', 'SameSite=Lax', 'Max-Age=31536000'];
  if (secure) bits.push('Secure');
  addCookie(res, bits.join('; '));
}

export async function handleLenderIntel(req, res, deps = {}) {
  setPrivate(res);
  const env = deps.env || process.env;
  if (!lenderIntelEnabled(env)) return sendHtml(res, 404, renderIntelMissing());
  const now = deps.now || new Date().toISOString();
  const depsEnv = { ...deps, env };
  try {
    if (req.method === 'POST') {
      const fields = await readFields(req);
      if (fields.password && !fields.action) {
        const login = await establishSession({ email: fields.email, password: fields.password }, depsEnv);
        if (!login.ok) return sendHtml(res, 401, renderIntelLogin('/staff/cockpit/lender-intel'));
        writeStaffCookie(res, req, login.session);
        const placed = placedId(fields.placed || queryOf(req).placed);
        return redirect(res, placed ? `/staff/cockpit/lender-intel/placed/${placed}` : '/staff/cockpit/lender-intel');
      }
      return sendHtml(res, 400, renderIntelMessage('Not available', 'Open lender intel in a browser.'));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendHtml(res, 405, renderIntelMessage('Not available', 'Open lender intel in a browser.'));
    }
    const session = readCookie(req, 'pf_staff');
    if (!session || !await sessionAllows(session, depsEnv)) {
      return sendHtml(res, 401, renderIntelLogin('/staff/cockpit/lender-intel'));
    }
    const loaded = await loadLenderIntel(env, deps.fetch || fetch, supabaseAccessToken(session), now);
    if (loaded.source === 'unavailable') {
      return sendHtml(res, 503, renderIntelMessage('Lender intel unavailable', loaded.warning));
    }
    const query = queryOf(req);
    const placed = placedId(query.placed);
    if (placed) {
      const model = placedEntry(loaded, placed);
      if (!model) return sendHtml(res, 404, renderIntelMessage('Not in the directory', 'That PLACED lender is not in this read.'));
      rememberVisit(res, req, now);
      return sendHtml(res, 200, renderPlacedPage(model));
    }
    const lastSeen = readCookie(req, 'pf_lender_seen');
    const view = buildIntelView(loaded, query, { now, lastSeen });
    rememberVisit(res, req, now);
    return sendHtml(res, 200, renderIntelPage(view));
  } catch (error) {
    console.error('[lender-intel]', error.code || 'lender_intel_failed');
    return sendHtml(res, 503, renderIntelMessage('Please try again', 'Lender intel is temporarily unavailable.'));
  }
}

export default function handler(req, res) {
  return handleLenderIntel(req, res, {});
}
