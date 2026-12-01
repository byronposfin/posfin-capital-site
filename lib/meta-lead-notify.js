// Drains pipeline.meta_lead_notify_outbox.
// Email uses the same sender as website fact-find alerts (lib/lead-email.js).
// Telegram uses the same bot as website fact-find alerts.
// WhatsApp uses lib/staff-whatsapp.js and stays off until its env vars are set.
// Nothing here messages the applicant.

import { leadEmailConfig } from './lead-ops.js';
import { sendLeadEmail } from './lead-email.js';
import { sendStaffWhatsApp, whatsAppConfig } from './staff-whatsapp.js';
import { appendRawLead, googleRawLeadClient, metaSheetConfig } from './meta-lead-sheet.js';

export const META_ALERT_EMAIL = 'byron.hill@posfincapital.com';

function clean(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function metaNotifyConfig(env = process.env) {
  const armed = env.META_LEAD_NOTIFY === 'true';
  const url = String(env.FF_SUPABASE_URL || env.PIPELINE_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.FF_ALERT_SERVICE_KEY || env.PIPELINE_SUPABASE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const email = leadEmailConfig(env);
  const token = String(env.FF_ALERT_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || '').trim();
  const chat = String(env.FF_ALERT_CHAT_ID || '').trim();
  const telegram = !!(token && chat);
  const whatsapp = whatsAppConfig(env);
  const sheet = metaSheetConfig(env);
  const recipient = String(env.META_LEAD_ALERT_EMAIL || META_ALERT_EMAIL).trim().toLowerCase();
  const ok = armed && !!url && !!key && (email.ok || telegram || whatsapp.enabled || sheet.ok);
  return { ok, armed, url, key, email, telegram, token, chat, whatsapp, sheet, recipient };
}

export function metaStaffEmail(payload) {
  const test = payload.is_test === true;
  const subject = `${test ? 'TEST — ' : ''}New Meta lead ${clean(payload.full_name, 80) || clean(payload.lead_id, 40) || ''}`.trim();
  const text = [
    test ? 'TEST LEAD — DO NOT CONTACT THE APPLICANT.' : 'New Meta instant-form lead.',
    `Name: ${clean(payload.full_name, 120) || '—'}`,
    `Email: ${clean(payload.email, 160) || '—'}`,
    `Phone: ${clean(payload.phone, 40) || '—'}`,
    `Form: ${clean(payload.form_name, 80) || '—'}`,
    `Campaign: ${clean(payload.campaign_name, 80) || '—'}`,
    'The card is on the deal flow board in Raw lead.',
    'https://posfincapital.com/staff/cockpit/pipeline',
    'Posfin Capital is the credit broker, not the lender. This alert is not a lending decision.',
  ].join('\n');
  return { subject, text };
}

export function metaTelegramText(payload) {
  const test = payload.is_test === true;
  return [
    test ? 'META LEAD — TEST — DO NOT CONTACT' : 'META LEAD',
    `Name: ${clean(payload.full_name, 120) || '—'}`,
    `Phone: ${clean(payload.phone, 40) || '—'}`,
    `Email: ${clean(payload.email, 160) || '—'}`,
    `Form: ${clean(payload.form_name, 80) || '—'}`,
    `Campaign: ${clean(payload.campaign_name, 80) || '—'}`,
    'Deal flow: https://posfincapital.com/staff/cockpit/pipeline',
  ].join('\n');
}

export function metaWhatsAppText(payload) {
  const test = payload.is_test === true ? 'TEST — do not contact. ' : '';
  return `${test}New Meta lead: ${clean(payload.full_name, 80) || 'unnamed'} ${clean(payload.phone, 40)}`.trim();
}

async function rpc(cfg, fetcher, name, args) {
  const response = await fetcher(`${cfg.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args || {}),
  });
  if (!response.ok) throw Error('meta_outbox_unavailable');
  return response.json();
}

export async function drainMetaNotifications(env = process.env, fetcher = fetch, deps = {}) {
  const cfg = metaNotifyConfig(env);
  if (!cfg.ok) return { ok: true, skipped: true, reason: 'not_configured', claimed: 0, sent: 0 };
  const result = { ok: true, skipped: false, claimed: 0, sent: 0, failed: 0 };
  const rows = await rpc(cfg, fetcher, 'meta_lead_notify_claim', { p_limit: 4 });
  const list = Array.isArray(rows) ? rows : [];
  result.claimed = list.length;
  for (const row of list) {
    const payload = row.payload || {};
    let emailState = 'skipped';
    let telegramState = 'skipped';
    let whatsappState = 'skipped';
    let sheetState = 'skipped';
    let error = '';
    if (cfg.email.ok && cfg.recipient === META_ALERT_EMAIL) {
      const message = metaStaffEmail(payload);
      const sent = await sendLeadEmail({
        provider: cfg.email.provider,
        apiKey: cfg.email.apiKey,
        gmailCred: cfg.email.gmailCred,
        gmailCredFallback: cfg.email.gmailCredFallback,
        from: cfg.email.from,
        to: cfg.recipient,
        subject: message.subject,
        text: message.text,
        idempotencyKey: row.id,
      }, fetcher);
      emailState = sent.outcome === 'sent' ? 'sent' : 'failed';
      if (emailState === 'failed') error = sent.errorCode || 'email_failed';
    }
    if (cfg.telegram) {
      try {
        const response = await fetcher(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: cfg.chat, text: metaTelegramText(payload) }),
        });
        const data = await response.json();
        telegramState = response.ok && data.ok ? 'sent' : 'failed';
        if (telegramState === 'failed') error = error || 'telegram_failed';
      } catch {
        telegramState = 'failed';
        error = error || 'telegram_failed';
      }
    }
    const wa = await sendStaffWhatsApp(cfg.whatsapp, metaWhatsAppText(payload), fetcher);
    whatsappState = wa.outcome === 'sent' ? 'sent' : (wa.outcome === 'failed' ? 'failed' : 'skipped');
    if (whatsappState === 'failed') error = error || wa.reason || 'whatsapp_failed';
    if (cfg.sheet.ok && row.sheet_state !== 'sent') {
      try {
        const client = deps.sheetClient || await googleRawLeadClient(cfg.sheet);
        const appended = await appendRawLead(cfg.sheet, payload, client);
        sheetState = appended.ok ? 'sent' : 'failed';
        if (!appended.ok) error = error || appended.reason || 'sheet_failed';
      } catch {
        sheetState = 'failed';
        error = error || 'sheet_failed';
      }
    }
    const states = [emailState, telegramState, whatsappState, sheetState];
    const sent = states.includes('sent');
    const failed = states.includes('failed');
    if (sent) result.sent += 1;
    if (failed) result.failed += 1;
    try {
      await rpc(cfg, fetcher, 'meta_lead_notify_finish', {
        p_id: row.id,
        p_lease_id: row.lease_id,
        p_email_state: emailState,
        p_telegram_state: telegramState,
        p_whatsapp_state: whatsappState,
        p_sheet_state: sheetState,
        p_error: error || null,
      });
    } catch {
      result.ok = false;
    }
  }
  if (result.failed) result.ok = false;
  return result;
}
