// Staff WhatsApp alerts. Disabled unless the env vars below are set.
// There is no provider in the repo today. Nothing is sent while this is off.
//
// STAFF_WHATSAPP_ENABLED=true
// STAFF_WHATSAPP_PROVIDER=twilio | meta_cloud
// STAFF_WHATSAPP_TOKEN
// STAFF_WHATSAPP_FROM            (twilio, e.g. whatsapp:+44...)
// STAFF_WHATSAPP_TO              (defaults to Lizzy, +447376630658)
// STAFF_WHATSAPP_ACCOUNT_SID     (twilio)
// STAFF_WHATSAPP_PHONE_NUMBER_ID (meta cloud)

export const LIZZY_WHATSAPP_E164 = '+447376630658';

export function whatsAppConfig(env = process.env) {
  const provider = String(env.STAFF_WHATSAPP_PROVIDER || '').trim().toLowerCase();
  const token = String(env.STAFF_WHATSAPP_TOKEN || '').trim();
  const enabled = env.STAFF_WHATSAPP_ENABLED === 'true' && (provider === 'twilio' || provider === 'meta_cloud') && !!token;
  const to = String(env.STAFF_WHATSAPP_TO || LIZZY_WHATSAPP_E164).trim();
  return {
    enabled,
    provider: enabled ? provider : '',
    token,
    from: String(env.STAFF_WHATSAPP_FROM || '').trim(),
    to,
    accountSid: String(env.STAFF_WHATSAPP_ACCOUNT_SID || '').trim(),
    phoneNumberId: String(env.STAFF_WHATSAPP_PHONE_NUMBER_ID || '').trim(),
  };
}

function clip(error) {
  return String(error || 'whatsapp_error').replace(/\s+/g, ' ').slice(0, 80);
}

export async function sendStaffWhatsApp(cfg, text, fetcher = fetch) {
  if (!cfg || !cfg.enabled) return { outcome: 'disabled', reason: 'not_configured' };
  const body = String(text || '').slice(0, 1000);
  try {
    if (cfg.provider === 'twilio') {
      if (!cfg.accountSid || !cfg.from || !cfg.to) return { outcome: 'disabled', reason: 'not_configured' };
      const auth = Buffer.from(`${cfg.accountSid}:${cfg.token}`).toString('base64');
      const response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          From: cfg.from.startsWith('whatsapp:') ? cfg.from : `whatsapp:${cfg.from}`,
          To: cfg.to.startsWith('whatsapp:') ? cfg.to : `whatsapp:${cfg.to}`,
          Body: body,
        }),
      });
      if (response.ok) return { outcome: 'sent' };
      return { outcome: 'failed', reason: clip(`twilio_${response.status}`) };
    }
    if (!cfg.phoneNumberId || !cfg.to) return { outcome: 'disabled', reason: 'not_configured' };
    const response = await fetcher(`https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cfg.to.replace(/\D/g, ''),
        type: 'text',
        text: { body },
      }),
    });
    if (response.ok) return { outcome: 'sent' };
    return { outcome: 'failed', reason: clip(`meta_${response.status}`) };
  } catch {
    return { outcome: 'failed', reason: 'whatsapp_network' };
  }
}
