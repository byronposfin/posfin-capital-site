// WhatsApp Cloud API webhook. Inbound messages are captured. Outbound Cloud API
// sends only when FEATURE_WA_FACTFIND_AUTOSEND is on. 658 is still on the phone
// app, so that flag stays off until the number is registered on the Cloud API.
import { readRaw } from '../lib/case-http.js';
import { runTurn } from '../lib/wa-factfind/run.js';
import { crmConfig, loadByWa, newConversation, saveLead } from '../lib/wa-factfind/store.js';
import { deliver, inboundMessages, signatureOk, verifySubscription } from '../lib/wa-factfind/whatsapp.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (typeof req.body === 'string') return req.body;
  const buf = await readRaw(req);
  if (buf) return buf.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  return '';
}

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  if (req.method === 'GET') {
    const query = req.query || {};
    const checked = verifySubscription({
      mode: query['hub.mode'],
      token: query['hub.verify_token'],
      challenge: query['hub.challenge'],
      expected: env.WA_VERIFY_TOKEN,
    });
    res.statusCode = checked.ok ? 200 : 403;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(checked.ok ? checked.challenge : 'forbidden');
    return;
  }
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('method');
    return;
  }
  const secret = String(env.WA_APP_SECRET || '');
  if (!secret) {
    res.statusCode = 503;
    res.end('not_configured');
    return;
  }
  const raw = await rawBody(req);
  if (!signatureOk(raw, req.headers['x-hub-signature-256'] || req.headers['X-Hub-Signature-256'], secret)) {
    res.statusCode = 403;
    res.end('forbidden');
    return;
  }
  let body;
  try { body = JSON.parse(raw || '{}'); }
  catch {
    res.statusCode = 400;
    res.end('bad_json');
    return;
  }
  const cfg = deps.cfg || crmConfig(env, deps.fetcher);
  if (!cfg.service) {
    res.statusCode = 503;
    res.end('not_configured');
    return;
  }
  const messages = inboundMessages(body);
  for (const message of messages) {
    const loaded = await loadByWa(cfg, message.from);
    if (!loaded.ok) {
      res.statusCode = 503;
      res.end('crm_failed');
      return;
    }
    const session = loaded.session || newConversation(message.from, env);
    if (message.id && session.messageIds.includes(message.id)) {
      if (!session.leadId && cfg.anon) await saveLead(cfg, session);
      continue;
    }
    const ran = await runTurn(session, message, { cfg, env, fetcher: deps.fetcher });
    if (!ran.ok) {
      res.statusCode = 503;
      res.end('crm_failed');
      return;
    }
    await deliver({ env, fetcher: deps.fetcher, to: message.from, body: ran.result.suggested });
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ ok: true }));
}
