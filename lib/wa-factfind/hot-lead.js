// Hot-lead fast lane. Equity comes from equity.js (stated figures or an AVM).
// The Telegram send uses the same bot and chat as the fact-find alert worker.
import { alertConfig } from '../ff-alert-outbox.js';
import { FIRM_LINE } from './copy.js';

export function hotTask(session, equity) {
  return {
    title: 'Hot lead — equity indicated, call now',
    detail: `Facebook WhatsApp fact find. Equity is indicated from ${equity && equity.source ? equity.source : 'the figures'}. Talk to them now. ${FIRM_LINE}. Not an offer of finance.`,
    priority: 'p1',
    status: 'open',
    owner_label: 'Byron',
    owner_of_next_move: 'posfin',
    needs_byron_approval: false,
    source_ref: `wa-hot:${session && session.id ? session.id : 'pending'}`,
  };
}

export function hotAlertText(reference, phone) {
  const lines = [
    'HOT LEAD — equity indicated',
    `Reference: ${reference || 'pending'}`,
  ];
  if (phone) lines.push(`Phone: ${String(phone).replace(/[\r\n]/g, '').slice(0, 30)}`);
  lines.push('Facebook WhatsApp fact find. Talk to them now.', 'Not an offer of finance.', FIRM_LINE);
  return lines.join('\n');
}

export async function alertByron({ env = process.env, fetcher = fetch, reference, phone }) {
  const cfg = alertConfig(env);
  if (!cfg.ok) return { sent: false, reason: 'alert_not_configured' };
  const text = hotAlertText(reference, phone);
  try {
    const response = await fetcher(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.FF_ALERT_CHAT_ID, text }),
    });
    const data = await response.json();
    if (response.ok && data.ok) return { sent: true, reason: 'sent' };
    return { sent: false, reason: 'rejected' };
  } catch {
    return { sent: false, reason: 'failed' };
  }
}
