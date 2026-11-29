// Forgotten resume-code recovery. The borrower only ever sees a neutral message.
// A fresh code and a one-tap link are sent to the contact on the draft, never returned here.
// Magic-link tokens are random; only their SHA-256 is stored. They are single-use and last 30 minutes.
import crypto from 'node:crypto';
import { normaliseUkMobile, ukMobileError } from './ff-uk.js';
import { sendRecoveryMessage } from './factfind-recover-send.js';

export const RECOVER_NEUTRAL = "If we have a fact-find under those details, we've sent you a link.";
export const RECOVER_LIMITED = 'Please wait a while before requesting another link.';
export const RECOVER_INVALID = 'Enter the mobile number or email address you used on the fact-find.';
export const OPEN_DENIED = 'This link has expired or already been used. Use Forgotten my code to request a new one.';
export const OPEN_RETRY = 'We could not open that link just now. Please try again in a moment.';
export const TOKEN_TTL_MS = 30 * 60 * 1000;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function recoveryOrigin(env = process.env) {
  const configured = String(env.FF_RECOVER_ORIGIN || '').trim().replace(/\/+$/, '');
  if (/^https:\/\/(www\.posfincapital\.com|posfincapital\.com)$/.test(configured)) return configured;
  if (env.VERCEL_ENV !== 'production' && /^https:\/\/[a-z0-9.-]+\.vercel\.app$/.test(configured)) return configured;
  return 'https://www.posfincapital.com';
}

export function clientIp(headers = {}) {
  const raw = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
  const clean = raw.replace(/[\u0000-\u001f]/g, '').slice(0, 64);
  return clean || 'unknown';
}

export function serviceRoleKey(env = process.env) {
  const key = String(env.FF_ALERT_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (key.length < 16) return '';
  if (/^sb_publishable_/i.test(key)) return '';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const role = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role;
      if (role === 'anon' || role === 'authenticated') return '';
    } catch {
      return '';
    }
  }
  return key;
}

export function normaliseRecoveryEmail(value) {
  const text = String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().toLowerCase();
  if (!text || text.length > 120 || !EMAIL.test(text)) return '';
  return text;
}

export function normaliseRecoveryPhone(value) {
  if (ukMobileError(value)) return { norm: '', e164: '' };
  const national = normaliseUkMobile(value).replace(/^0/, '');
  if (!/^7\d{9}$/.test(national)) return { norm: '', e164: '' };
  return { norm: national, e164: `+44${national}` };
}

export function normaliseResumeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function newResumeCode(bytes = crypto.randomBytes(12)) {
  const raw = [...bytes].slice(0, 12).map((b) => ALPH[b % 32]).join('');
  return raw.match(/.{4}/g).join('-');
}

export function newRecoveryToken(bytes = crypto.randomBytes(32)) {
  return Buffer.from(bytes).toString('base64url');
}

export function recoveryRateKeys({ salt, ip, emailNorm = '', phoneNorm = '', kind = 'recover' }) {
  const ipKey = `${sha256(`${salt}|${kind}|ip|${ip}`).slice(0, 40)}:${kind}`;
  if (kind !== 'recover') return [{ key: ipKey, limit: 20, window: 600 }];
  const keys = [{ key: ipKey, limit: 3, window: 3600 }];
  if (emailNorm) keys.push({ key: `${sha256(`${salt}|recover|email|${emailNorm}`).slice(0, 40)}:recover`, limit: 3, window: 3600 });
  if (phoneNorm) keys.push({ key: `${sha256(`${salt}|recover|phone|${phoneNorm}`).slice(0, 40)}:recover`, limit: 3, window: 3600 });
  return keys;
}

export function createRecoveryRateLimiter({ limit = 3, windowMs = 60 * 60 * 1000, now = () => Date.now() } = {}) {
  const buckets = new Map();
  return function hit(key) {
    const t = now();
    const row = buckets.get(key);
    if (!row || t - row.start >= windowMs) {
      buckets.set(key, { start: t, hits: 1 });
      return true;
    }
    row.hits += 1;
    return row.hits <= limit;
  };
}

function stageOf(row) {
  return row.formStage || row.form_stage || '';
}

function stampOf(row) {
  return String(row.updatedAt || row.updated_at || '');
}

// Every contact the borrower typed must match the same partial draft.
// Submitted fact-finds are ignored. The latest partial draft wins.
export function selectRecoveryDraft(rows, { emailNorm = '', phoneNorm = '' } = {}) {
  if (!emailNorm && !phoneNorm) return null;
  const matches = (rows || []).filter((row) => {
    if (stageOf(row) !== 'partial') return false;
    const email = String(row.emailNorm ?? row.email_norm ?? '').trim().toLowerCase();
    const phone = String(row.phoneNorm ?? row.phone_norm ?? '').trim();
    if (emailNorm && email !== emailNorm) return false;
    if (phoneNorm && phone !== phoneNorm) return false;
    return true;
  });
  matches.sort((a, b) => stampOf(b).localeCompare(stampOf(a)));
  return matches[0] || null;
}

export function openToken(record, now) {
  if (!record) return { ok: false, reason: 'missing' };
  if (record.usedAt) return { ok: false, reason: 'used' };
  if (!(now < record.expiresAt)) return { ok: false, reason: 'expired' };
  return { ok: true };
}

export function createMemoryStore(drafts) {
  const tokens = new Map();
  return {
    tokens,
    async match({ emailNorm, phoneNorm }) {
      const row = selectRecoveryDraft(drafts, { emailNorm, phoneNorm });
      if (!row) return null;
      return { leadId: row.id, resumeHash: row.resumeHash };
    },
    async hold(row) {
      if (tokens.has(row.tokenHash)) return false;
      const draft = drafts.find((item) => item.id === row.leadId && item.formStage === 'partial' && item.resumeHash === row.previousHash);
      if (!draft) return false;
      tokens.set(row.tokenHash, { ...row, usedAt: null });
      return true;
    },
    async commit(tokenHash) {
      const token = tokens.get(tokenHash);
      if (!token || token.usedAt) return false;
      const draft = drafts.find((item) => item.id === token.leadId && item.formStage === 'partial');
      if (!draft) return false;
      if (draft.resumeHash !== token.previousHash && draft.resumeHash !== token.resumeHash) return false;
      draft.resumeHash = token.resumeHash;
      for (const [hash, other] of tokens) {
        if (hash !== tokenHash && other.leadId === token.leadId && !other.usedAt) other.usedAt = Date.now();
      }
      return true;
    },
    async drop(tokenHash) {
      const token = tokens.get(tokenHash);
      if (token && !token.usedAt) tokens.delete(tokenHash);
    },
    async open({ tokenHash, replacementHash, now }) {
      const token = tokens.get(tokenHash);
      const gate = openToken(token, now);
      if (!gate.ok) return { ok: false, reason: gate.reason };
      token.usedAt = now;
      const draft = drafts.find((item) => item.id === token.leadId && item.formStage === 'partial' && (item.resumeHash === token.previousHash || item.resumeHash === token.resumeHash));
      if (!draft) return { ok: false, reason: 'missing' };
      draft.resumeHash = replacementHash;
      return {
        ok: true,
        reference: draft.reference,
        status: 'draft',
        step: draft.step,
        answers: draft.answers,
        savedAt: draft.updatedAt,
      };
    },
  };
}

async function serviceRpc(fetcher, url, serviceKey, name, body) {
  const response = await fetcher(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('recover_storage');
  return response.json();
}

export function createSupabaseRecoveryStore({ url, serviceKey, fetcher = fetch }) {
  const rpc = (name, body) => serviceRpc(fetcher, url, serviceKey, name, body);
  return {
    async match({ emailNorm, phoneNorm }) {
      const data = await rpc('factfind_recover_match', { p_email: emailNorm || '', p_phone: phoneNorm || '' });
      if (!data || data.found !== true || !data.lead_id || !/^[0-9a-f]{64}$/.test(data.resume_hash || '')) return null;
      return { leadId: data.lead_id, resumeHash: data.resume_hash };
    },
    async hold(row) {
      return await rpc('factfind_recover_hold', {
        p_lead_id: row.leadId,
        p_previous_hash: row.previousHash,
        p_resume_hash: row.resumeHash,
        p_token_hash: row.tokenHash,
        p_expires_at: new Date(row.expiresAt).toISOString(),
      }) === true;
    },
    async commit(tokenHash) {
      return await rpc('factfind_recover_commit', { p_token_hash: tokenHash }) === true;
    },
    async drop(tokenHash) {
      await rpc('factfind_recover_drop', { p_token_hash: tokenHash });
    },
    async open({ tokenHash, replacementHash }) {
      const data = await rpc('factfind_recover_open', { p_token_hash: tokenHash, p_replacement_hash: replacementHash });
      if (!data || data.ok !== true) return { ok: false, reason: 'missing' };
      return {
        ok: true,
        reference: data.reference,
        status: 'draft',
        step: data.step,
        answers: data.answers && typeof data.answers === 'object' ? data.answers : {},
        savedAt: data.saved_at,
      };
    },
  };
}

export function publicRecoverBody(result) {
  if (result && result.kind === 'invalid') return { status: 400, body: { ok: false, error: 'bad_contact', message: RECOVER_INVALID } };
  if (result && result.kind === 'limited') return { status: 200, body: { ok: true, message: RECOVER_LIMITED } };
  return { status: 200, body: { ok: true, message: RECOVER_NEUTRAL } };
}

export async function requestRecovery({
  email, phone, ip = 'unknown', now = Date.now(), origin, store, rateHit, send, log = () => {},
  code = newResumeCode(), token = newRecoveryToken(),
}) {
  const emailNorm = normaliseRecoveryEmail(email);
  const phoneParts = normaliseRecoveryPhone(phone);
  if (!emailNorm && !phoneParts.norm) {
    log({ outcome: 'invalid' });
    return { kind: 'invalid' };
  }
  const allowed = await rateHit({ ip, emailNorm, phoneNorm: phoneParts.norm });
  if (!allowed) {
    log({ outcome: 'limited' });
    return { kind: 'limited' };
  }
  let match = null;
  try {
    match = await store.match({ emailNorm, phoneNorm: phoneParts.norm });
  } catch {
    log({ outcome: 'storage' });
    return { kind: 'neutral' };
  }
  if (!match) {
    log({ outcome: 'none' });
    return { kind: 'neutral' };
  }
  const tokenHash = sha256(token);
  const resumeHash = sha256(normaliseResumeCode(code));
  const held = await store.hold({
    leadId: match.leadId,
    previousHash: match.resumeHash,
    resumeHash,
    tokenHash,
    expiresAt: now + TOKEN_TTL_MS,
  });
  if (!held) {
    log({ outcome: 'none' });
    return { kind: 'neutral' };
  }
  const link = `${origin}/fact-find#recover=${encodeURIComponent(token)}`;
  let delivery;
  try {
    delivery = await send({ emailNorm, e164: phoneParts.e164, code, link, tokenHash });
  } catch {
    await store.drop(tokenHash);
    log({ outcome: 'send_failed' });
    return { kind: 'neutral' };
  }
  if (!delivery || !delivery.ok) {
    await store.drop(tokenHash);
    log({ outcome: delivery && delivery.unconfigured ? 'unconfigured' : 'send_failed' });
    return { kind: 'neutral' };
  }
  try {
    const committed = await store.commit(tokenHash);
    log(committed ? { outcome: 'sent', channels: delivery.channels || [] } : { outcome: 'commit_failed' });
  } catch {
    log({ outcome: 'commit_failed' });
  }
  return { kind: 'neutral' };
}

export async function openRecovery({ token, now = Date.now(), store, log = () => {}, code = newResumeCode() }) {
  const raw = String(token || '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(raw)) {
    log({ outcome: 'open_denied' });
    return { ok: false, message: OPEN_DENIED };
  }
  let opened;
  try {
    opened = await store.open({
      tokenHash: sha256(raw),
      replacementHash: sha256(normaliseResumeCode(code)),
      now,
    });
  } catch {
    log({ outcome: 'storage' });
    return { ok: false, message: OPEN_RETRY };
  }
  if (!opened || !opened.ok) {
    log({ outcome: 'open_denied' });
    return { ok: false, message: OPEN_DENIED };
  }
  log({ outcome: 'open_ok' });
  return {
    ok: true,
    code,
    reference: opened.reference,
    status: 'draft',
    step: opened.step,
    answers: opened.answers,
    savedAt: opened.savedAt,
  };
}

function safeLog(entry) {
  const outcome = String(entry && entry.outcome || 'unknown').replace(/[^a-z_]/g, '').slice(0, 40) || 'unknown';
  const channels = Array.isArray(entry && entry.channels)
    ? entry.channels.filter((channel) => channel === 'email' || channel === 'sms')
    : undefined;
  console.error('factfind_recover', JSON.stringify(channels ? { outcome, channels } : { outcome }));
}

async function allowRate(rateHit, keys) {
  for (const item of keys) {
    const allowed = await rateHit(item.key, item.limit, item.window);
    if (allowed !== true) return false;
  }
  return true;
}

export async function handleFactfindRecovery({ req, res, send, cfg, env = process.env, body = {}, action, rateHit, fetcher = fetch }) {
  const origin = recoveryOrigin(env);
  const key = serviceRoleKey(env);
  const ready = !!(cfg && cfg.ok && cfg.url && key);
  if (action === 'open_recover') {
    if (!ready) {
      safeLog({ outcome: 'unconfigured' });
      return send(res, 200, { ok: false, message: OPEN_RETRY });
    }
    try {
      const allowed = await allowRate(rateHit, recoveryRateKeys({ salt: cfg.salt, ip: clientIp(req.headers || {}), kind: 'open' }));
      if (!allowed) return send(res, 200, { ok: false, message: OPEN_RETRY });
    } catch {
      safeLog({ outcome: 'storage' });
      return send(res, 200, { ok: false, message: OPEN_RETRY });
    }
    const opened = await openRecovery({
      token: body.token,
      store: createSupabaseRecoveryStore({ url: cfg.url, serviceKey: key, fetcher }),
      log: safeLog,
    });
    if (!opened.ok) return send(res, 200, { ok: false, message: opened.message });
    return send(res, 200, {
      ok: true,
      code: opened.code,
      reference: opened.reference,
      status: opened.status,
      step: opened.step,
      answers: opened.answers,
      savedAt: opened.savedAt,
    });
  }

  const emailNorm = normaliseRecoveryEmail(body.email);
  const phone = normaliseRecoveryPhone(body.phone);
  if (!emailNorm && !phone.norm) {
    safeLog({ outcome: 'invalid' });
    return send(res, 400, publicRecoverBody({ kind: 'invalid' }).body);
  }
  if (!ready) {
    safeLog({ outcome: 'unconfigured' });
    return send(res, 200, publicRecoverBody({ kind: 'neutral' }).body);
  }
  try {
    const allowed = await allowRate(rateHit, recoveryRateKeys({
      salt: cfg.salt, ip: clientIp(req.headers || {}), emailNorm, phoneNorm: phone.norm,
    }));
    if (!allowed) {
      safeLog({ outcome: 'limited' });
      return send(res, 200, publicRecoverBody({ kind: 'limited' }).body);
    }
  } catch {
    safeLog({ outcome: 'storage' });
    return send(res, 200, publicRecoverBody({ kind: 'neutral' }).body);
  }
  const result = await requestRecovery({
    email: body.email,
    phone: body.phone,
    origin,
    store: createSupabaseRecoveryStore({ url: cfg.url, serviceKey: key, fetcher }),
    rateHit: async () => true,
    send: (payload) => sendRecoveryMessage({ ...payload, env, fetcher }),
    log: safeLog,
  });
  const pub = publicRecoverBody(result);
  return send(res, pub.status, pub.body);
}
