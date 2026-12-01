// WhatsApp Cloud API adapter. Sending is refused unless FEATURE_WA_FACTFIND_AUTOSEND is on.
import crypto from 'node:crypto';
import { autosendEnabled } from './flags.js';

export function verifySubscription({ mode, token, challenge, expected }) {
  const given = String(token || '');
  const want = String(expected || '');
  if (mode !== 'subscribe' || !given || !want || given.length !== want.length) return { ok: false };
  const match = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want));
  if (!match) return { ok: false };
  return { ok: true, challenge: String(challenge || '') };
}

export function signatureOk(rawBody, header, secret) {
  const key = String(secret || '');
  if (!key) return false;
  const given = String(header || '').replace(/^sha256=/i, '').trim();
  const mac = crypto.createHmac('sha256', key).update(rawBody || '').digest('hex');
  if (given.length !== mac.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(mac));
}

export function inboundMessages(body) {
  const out = [];
  const entries = body && Array.isArray(body.entry) ? body.entry : [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const message of value.messages || []) {
        const from = String(message.from || '');
        const id = String(message.id || '');
        if (!from || !id) continue;
        if (message.type === 'text' && message.text && message.text.body) {
          out.push({ id, from, text: String(message.text.body), media: '' });
        } else if (message.type === 'image' || message.type === 'document') {
          out.push({ id, from, text: '', media: message.type });
        }
      }
    }
  }
  return out;
}

export async function deliver({ env = {}, fetcher = fetch, to, body }) {
  if (!autosendEnabled(env)) return { sent: false, reason: 'autosend_off' };
  const token = String(env.WA_ACCESS_TOKEN || '').trim();
  const phoneId = String(env.WA_PHONE_NUMBER_ID || '').trim();
  if (!token || !phoneId || !to || !body) return { sent: false, reason: 'whatsapp_not_configured' };
  try {
    const response = await fetcher(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { preview_url: false, body: String(body).slice(0, 4000) },
      }),
    });
    return { sent: response.ok === true, reason: response.ok ? 'sent' : 'send_failed' };
  } catch {
    return { sent: false, reason: 'send_failed' };
  }
}
