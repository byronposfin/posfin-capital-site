// A call offer uses the existing Grok voice bridge when a URL is configured.
// Otherwise Lizzy sends the tap-to-call link and the desk gets a callback task.
// This file does not change Twilio or Railway.
import { POSFIN_PHONE_DISPLAY, POSFIN_PHONE_E164, POSFIN_PHONE_TEL } from '../contact.js';
import { OFFICE_DISPLAY, OFFICE_TEL } from './copy.js';

export function bridgeUrl(env = {}) {
  const raw = String(env.GROK_VOICE_BRIDGE_URL || env.VOICE_BRIDGE_URL || '').trim();
  if (!/^https:\/\/[^\s]+$/i.test(raw)) return '';
  return raw;
}

export function callbackTask(session) {
  const answers = (session && session.state && session.state.answers) || {};
  const phone = answers.phone || '';
  return {
    title: 'Call back this Facebook WhatsApp lead',
    detail: `They asked for a call. Lizzy's line for the tap-to-call is ${POSFIN_PHONE_DISPLAY}. Byron or Chris can call. Office line ${OFFICE_DISPLAY}.`,
    priority: 'p2',
    status: 'open',
    owner_label: 'Byron',
    owner_of_next_move: 'posfin',
    source_ref: `wa-callback:${session && session.id ? session.id : 'pending'}`,
    phone,
  };
}

export function callOffer() {
  return {
    tap: POSFIN_PHONE_TEL,
    display: POSFIN_PHONE_DISPLAY,
    e164: POSFIN_PHONE_E164,
    office: OFFICE_TEL,
    officeDisplay: OFFICE_DISPLAY,
  };
}

export async function requestCall({ env = {}, fetcher = fetch, session }) {
  const offer = callOffer();
  const task = callbackTask(session);
  const url = bridgeUrl(env);
  if (!url) return { requested: false, reason: 'no_bridge', ...offer, task };
  const answers = session?.state?.answers || {};
  const token = String(env.VOICE_BRIDGE_TOKEN || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: answers.phone || '',
        from: 'lizzy',
        reference: session?.reference || '',
        channel: 'whatsapp_658',
      }),
    });
    return { requested: response.ok === true, reason: response.ok ? 'bridge' : 'bridge_failed', ...offer, task };
  } catch {
    return { requested: false, reason: 'bridge_failed', ...offer, task };
  }
}
