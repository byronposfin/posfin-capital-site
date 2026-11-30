// Sends a forgotten-code message to the contact the borrower already gave us.
// Email reuses the lead sender (Resend, Mailgun, or Gmail). SMS is Twilio.
// Nothing in this module writes a log line, so a message body cannot leak into logs.
import { sendLeadEmail } from './lead-email.js';

export const POSFIN_SMS_FROM = '+447365587773';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function recoverySendConfig(env = process.env) {
  const resendKey = String(env.RESEND_API_KEY || '').trim();
  const legacyKey = String(env.LEAD_EMAIL_API_KEY || '').trim();
  let provider = String(env.LEAD_EMAIL_PROVIDER || '').trim().toLowerCase();
  if (!provider && resendKey) provider = 'resend';
  const apiKey = provider === 'resend' ? (resendKey || legacyKey) : legacyKey;
  const from = String(env.LEAD_EMAIL_FROM || '').trim();
  const gmailCred = env.GOOGLE_SA_B64 || '';
  const gmailCredFallback = env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  const emailOk = provider === 'gmail'
    ? !!(gmailCred || gmailCredFallback) && !!from
    : (provider === 'resend' || provider === 'mailgun')
      && !!apiKey
      && !!from
      && (provider !== 'mailgun' || !!String(env.LEAD_EMAIL_MAILGUN_DOMAIN || '').trim());
  const accountSid = String(env.TWILIO_ACCOUNT_SID || '').trim();
  const authToken = String(env.TWILIO_AUTH_TOKEN || '').trim();
  const requestedFrom = String(env.TWILIO_FROM_NUMBER || '').trim();
  const fromSms = /^\+[1-9]\d{7,15}$/.test(requestedFrom) ? requestedFrom : POSFIN_SMS_FROM;
  return {
    email: emailOk ? {
      ok: true, provider, apiKey, from, gmailCred, gmailCredFallback,
      mailgunDomain: env.LEAD_EMAIL_MAILGUN_DOMAIN,
      mailgunHost: env.LEAD_EMAIL_MAILGUN_HOST,
    } : { ok: false },
    sms: accountSid && authToken ? { ok: true, accountSid, authToken, from: fromSms } : { ok: false },
  };
}

export function recoveryEmail({ code, link }) {
  const text = [
    'You asked Posfin Capital to send your fact-find resume details.',
    '',
    `Resume code: ${code}`,
    '',
    'Or open your saved draft. This link works once and expires in 30 minutes:',
    link,
    '',
    'If you did not ask for this, ignore this message.',
    '',
    'Posfin Capital Limited is an authorised credit broker, not a lender. FCA FRN 913022.',
  ].join('\n');
  const safeLink = escapeHtml(link);
  const html = [
    '<p>You asked Posfin Capital to send your fact-find resume details.</p>',
    `<p>Resume code: <strong>${escapeHtml(code)}</strong></p>`,
    `<p>Or open your saved draft. This link works once and expires in 30 minutes:<br><a href="${safeLink}">${safeLink}</a></p>`,
    '<p>If you did not ask for this, ignore this message.</p>',
    '<p>Posfin Capital Limited is an authorised credit broker, not a lender. FCA FRN 913022.</p>',
  ].join('');
  return { subject: 'Your Posfin fact-find link', text, html };
}

export function recoverySms({ code, link }) {
  return `Posfin Capital: your fact-find code is ${code}. Open your draft (works once, 30 min): ${link}`;
}

export async function sendTwilioSms({ accountSid, authToken, from, to, body }, fetcher) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 8000);
  try {
    const response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
      method: 'POST',
      signal: ac.signal,
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ From: from, To: to, Body: body }),
    });
    return { ok: response.ok === true };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendRecoveryMessage({ emailNorm = '', e164 = '', code, link, tokenHash, env = process.env, fetcher = fetch }) {
  const cfg = recoverySendConfig(env);
  const channels = [];
  const emailWanted = !!emailNorm;
  const smsWanted = !!e164;
  if (emailWanted) {
    if (!cfg.email.ok) {
      if (!smsWanted || !cfg.sms.ok) return { ok: false, unconfigured: true, channels };
    } else {
      const message = recoveryEmail({ code, link });
      const result = await sendLeadEmail({
        ...cfg.email,
        to: emailNorm,
        subject: message.subject,
        text: message.text,
        html: message.html,
        idempotencyKey: tokenHash,
      }, fetcher);
      if (result.outcome === 'sent') channels.push('email');
    }
  }
  if (smsWanted) {
    if (!cfg.sms.ok) return { ok: channels.length > 0, unconfigured: channels.length === 0, channels };
    const sms = await sendTwilioSms({
      accountSid: cfg.sms.accountSid,
      authToken: cfg.sms.authToken,
      from: cfg.sms.from,
      to: e164,
      body: recoverySms({ code, link }),
    }, fetcher);
    if (sms.ok) channels.push('sms');
  }
  return { ok: channels.length > 0, unconfigured: channels.length === 0, channels };
}
