// Staff assist. Produces the next message for a person to send. Never calls the
// WhatsApp Cloud API, even when FEATURE_WA_FACTFIND_AUTOSEND is on.
import { readCookie, readFields, setPrivate } from '../lib/case-http.js';
import { sessionAllows } from '../lib/cockpit-store.js';
import { esc } from '../lib/wa-factfind/page.js';
import { FIRM_LINE } from '../lib/wa-factfind/copy.js';
import { autosendEnabled } from '../lib/wa-factfind/flags.js';
import { runTurn } from '../lib/wa-factfind/run.js';
import { crmConfig, loadByWa, newConversation } from '../lib/wa-factfind/store.js';

function waDigits(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `44${digits.slice(1)}`;
  return digits;
}

function page(suggested, note, env) {
  const box = suggested ? `<label for="out">Send this on WhatsApp</label><textarea id="out" readonly>${esc(suggested)}</textarea>` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>WhatsApp fact find</title><style>body{margin:0;background:#faf8f3;color:#1c184f;font:16px/1.5 Georgia,serif}main{max-width:640px;margin:auto;padding:24px}textarea,input{width:100%;padding:10px;font:16px/1.4 Georgia,serif}button{background:#008f8a;color:#fff;border:0;padding:12px 16px}p.note{color:#626071}</style></head><body><main><h1>Staff assist</h1><p>${esc(FIRM_LINE)}</p><p class="note">Paste the lead's latest WhatsApp message. This suggests the reply for you to send. Automatic sending is ${autosendEnabled(env) ? 'on' : 'off'}.</p>${note ? `<p>${esc(note)}</p>` : ''}<form method="post"><label for="wa">Their WhatsApp number</label><input id="wa" name="wa" inputmode="tel" autocomplete="off"><label for="text">Their message</label><textarea id="text" name="text" rows="4"></textarea><p><button type="submit">Suggest the reply</button></p></form>${box}</main></body></html>`;
}

export default async function handler(req, res, deps = {}) {
  setPrivate(res);
  const env = deps.env || process.env;
  const allow = deps.allow || ((request) => sessionAllows(readCookie(request, 'pf_staff'), { env }));
  const allowed = await allow(req);
  if (!allowed) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page('', 'Sign in on the staff desk, then open this page again.', env));
    return;
  }
  if (req.method === 'GET') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page('', '', env));
    return;
  }
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('method');
    return;
  }
  const fields = deps.body || await readFields(req);
  const waId = waDigits(fields.wa || fields.wa_id);
  const text = String(fields.text || '');
  if (!waId) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'wa_required' }));
    return;
  }
  const cfg = deps.cfg || crmConfig(env, deps.fetcher);
  let session = fields.state || null;
  if (!session && cfg.service) {
    const loaded = await loadByWa(cfg, waId);
    if (!loaded.ok) {
      res.statusCode = 503;
      res.end(JSON.stringify({ ok: false, error: 'crm_failed' }));
      return;
    }
    session = loaded.session;
  }
  if (!session) session = newConversation(waId, env);
  const ran = await runTurn({ ...session, waId }, { text, media: fields.media || '' }, { cfg, env, fetcher: deps.fetcher });
  const suggested = ran.result ? ran.result.suggested : '';
  const wantsJson = String(req.headers.accept || '').includes('application/json') || fields.format === 'json';
  if (wantsJson || fields.format === 'json') {
    res.statusCode = ran.ok ? 200 : 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: ran.ok, suggested, sent: false, autosend: false }));
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(page(suggested, ran.ok ? '' : 'The reply is ready, and the CRM write did not complete.', env));
}
