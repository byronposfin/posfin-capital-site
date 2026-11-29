import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/factfind.js';
import {
  OPEN_DENIED, RECOVER_LIMITED, RECOVER_NEUTRAL, TOKEN_TTL_MS,
  clientIp, createMemoryStore, createRecoveryRateLimiter, newRecoveryToken, normaliseRecoveryEmail,
  normaliseRecoveryPhone, normaliseResumeCode, openRecovery, publicRecoverBody, recoveryOrigin,
  recoveryRateKeys, requestRecovery, selectRecoveryDraft, sha256,
} from '../lib/factfind-recover.js';
import { POSFIN_SMS_FROM, recoverySendConfig, sendRecoveryMessage } from '../lib/factfind-recover-send.js';

const HASH = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function draft(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    formStage: 'partial',
    emailNorm: 'alex@example.com',
    phoneNorm: '7700900123',
    resumeHash: HASH,
    reference: 'POSFIN-WEB-AB2345',
    step: 2,
    answers: { full_name: 'Alex Example', email: 'alex@example.com', phone: '07700900123', loan_amount: '200000' },
    updatedAt: '2026-11-20T12:00:00.000Z',
    ...overrides,
  };
}

function limiter(now = 1_700_000_000_000) {
  const hit = createRecoveryRateLimiter({ limit: 3, now: () => now });
  return async function rateHit({ ip = '203.0.113.5', emailNorm = '', phoneNorm = '' }) {
    if (!hit(`ip:${ip}`)) return false;
    if (emailNorm && !hit(`email:${emailNorm}`)) return false;
    if (phoneNorm && !hit(`phone:${phoneNorm}`)) return false;
    return true;
  };
}

test('UK mobiles and emails normalise to the stored draft form', () => {
  const expected = { norm: '7700900123', e164: '+447700900123' };
  for (const phone of ['07700900123', '07700 900123', '+44 7700 900123', '+447700900123', '00447700900123']) {
    assert.deepEqual(normaliseRecoveryPhone(phone), expected);
  }
  assert.deepEqual(normaliseRecoveryPhone('02079460000'), { norm: '', e164: '' });
  assert.deepEqual(normaliseRecoveryPhone(''), { norm: '', e164: '' });
  assert.equal(normaliseRecoveryEmail('  Alex@Example.com '), 'alex@example.com');
  assert.equal(normaliseRecoveryEmail('not-an-email'), '');
  assert.equal(normaliseRecoveryPhone('07700900123').norm, '7700900123');
});

test('a match needs every contact supplied, stays on partial drafts, and prefers the latest', () => {
  const older = draft({ id: 'older', updatedAt: '2026-11-01T00:00:00.000Z', resumeHash: HASH_B });
  const latest = draft();
  const submitted = draft({ id: 'submitted', formStage: 'submitted', updatedAt: '2026-11-28T00:00:00.000Z' });
  const rows = [older, submitted, latest];
  assert.equal(selectRecoveryDraft(rows, { emailNorm: 'alex@example.com' }).id, latest.id);
  assert.equal(selectRecoveryDraft(rows, { phoneNorm: '7700900123' }).id, latest.id);
  assert.equal(selectRecoveryDraft(rows, { emailNorm: 'alex@example.com', phoneNorm: '7700900999' }), null);
  assert.equal(selectRecoveryDraft(rows, { emailNorm: 'other@example.com' }), null);
  assert.equal(selectRecoveryDraft(rows, {}), null);
  assert.equal(selectRecoveryDraft([submitted], { emailNorm: 'alex@example.com' }), null);
});

test('a match and a miss return the same neutral body, with no code, link, or draft', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const sent = [];
  const send = async (payload) => { sent.push(payload); return { ok: true, channels: ['email'] }; };
  const shared = { now: Date.parse('2026-11-29T12:00:00Z'), origin: 'https://www.posfincapital.com', store, send, rateHit: limiter() };
  const hit = publicRecoverBody(await requestRecovery({ ...shared, email: 'Alex@Example.com', phone: '' }));
  const miss = publicRecoverBody(await requestRecovery({ ...shared, email: 'nobody@example.com', phone: '' }));
  assert.deepEqual(hit, miss);
  assert.equal(hit.body.message, RECOVER_NEUTRAL);
  assert.equal(hit.status, 200);
  const packed = JSON.stringify(hit);
  assert.equal(packed.includes('POSFIN-WEB'), false);
  assert.equal(packed.includes('Alex'), false);
  assert.equal(packed.includes('resume'), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].emailNorm, 'alex@example.com');
  assert.equal(sent[0].e164, '');
  assert.match(sent[0].link, /^https:\/\/www\.posfincapital\.com\/fact-find#recover=/);
  assert.equal(packed.includes(sent[0].code), false);
  assert.equal(packed.includes(sent[0].link), false);
});

test('both contacts must match, and only the supplied channel is used', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const sent = [];
  const send = async (payload) => { sent.push(payload); return { ok: true, channels: payload.e164 ? ['sms'] : ['email'] }; };
  const shared = { now: Date.parse('2026-11-29T12:00:00Z'), origin: 'https://www.posfincapital.com', store, send, rateHit: limiter() };
  const mismatch = publicRecoverBody(await requestRecovery({
    ...shared, email: 'alex@example.com', phone: '07700900999',
  }));
  assert.equal(mismatch.body.message, RECOVER_NEUTRAL);
  assert.equal(sent.length, 0);
  assert.equal(drafts[0].resumeHash, HASH);
  await requestRecovery({ ...shared, email: '', phone: '07700 900123', code: 'ABCD-EFGH-JKLM', token: newRecoveryToken() });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].emailNorm, '');
  assert.equal(sent[0].e164, '+447700900123');
  assert.equal(sent[0].code, 'ABCD-EFGH-JKLM');
});

test('issuing a code replaces the stored hash so the old code no longer matches', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const code = 'ABCD-EFGH-JKLM';
  const token = newRecoveryToken();
  await requestRecovery({
    email: 'alex@example.com', phone: '', now: Date.parse('2026-11-29T12:00:00Z'),
    origin: 'https://www.posfincapital.com', store, code, token,
    rateHit: async () => true,
    send: async () => ({ ok: true, channels: ['email'] }),
  });
  assert.notEqual(drafts[0].resumeHash, HASH);
  assert.equal(drafts[0].resumeHash, sha256(normaliseResumeCode(code)));
  assert.equal([...store.tokens.keys()].includes(token), false);
  assert.equal(store.tokens.has(sha256(token)), true);
  assert.equal(store.tokens.get(sha256(token)).expiresAt - Date.parse('2026-11-29T12:00:00Z'), TOKEN_TTL_MS);
});

test('a failed or unconfigured send leaves the old code in place and stores no token', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const body = publicRecoverBody(await requestRecovery({
    email: 'alex@example.com', phone: '07700900123', now: Date.parse('2026-11-29T12:00:00Z'),
    origin: 'https://www.posfincapital.com', store, rateHit: async () => true,
    send: async () => ({ ok: false, unconfigured: true, channels: [] }),
  }));
  assert.equal(body.body.message, RECOVER_NEUTRAL);
  assert.equal(drafts[0].resumeHash, HASH);
  assert.equal(store.tokens.size, 0);
});

test('a magic link expires after 30 minutes and cannot be used twice', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const token = newRecoveryToken();
  const now = Date.parse('2026-11-29T12:00:00Z');
  await requestRecovery({
    email: 'alex@example.com', phone: '', now, origin: 'https://www.posfincapital.com', store, token,
    code: 'ABCD-EFGH-JKLM', rateHit: async () => true,
    send: async () => ({ ok: true, channels: ['email'] }),
  });
  const expired = await openRecovery({ token, now: now + TOKEN_TTL_MS, store, code: 'WXYZ-2345-6789' });
  assert.equal(expired.ok, false);
  assert.equal(expired.message, OPEN_DENIED);
  assert.equal(expired.answers, undefined);
  assert.equal(expired.code, undefined);
  assert.equal(drafts[0].resumeHash, sha256(normaliseResumeCode('ABCD-EFGH-JKLM')));

  const fresh = [draft()];
  const freshStore = createMemoryStore(fresh);
  const freshToken = newRecoveryToken();
  await requestRecovery({
    email: 'alex@example.com', phone: '', now, origin: 'https://www.posfincapital.com', store: freshStore, token: freshToken,
    code: 'ABCD-EFGH-JKLM', rateHit: async () => true,
    send: async () => ({ ok: true, channels: ['email'] }),
  });
  const first = await openRecovery({ token: freshToken, now: now + TOKEN_TTL_MS - 1, store: freshStore, code: 'WXYZ-2345-6789' });
  const second = await openRecovery({ token: freshToken, now: now + 1000, store: freshStore, code: 'MNPQ-RSTU-VWXY' });
  assert.equal(first.ok, true);
  assert.equal(first.code, 'WXYZ-2345-6789');
  assert.equal(first.answers.full_name, 'Alex Example');
  assert.equal(second.ok, false);
  assert.equal(second.message, OPEN_DENIED);
  assert.equal(second.answers, undefined);
  assert.equal(fresh[0].resumeHash, sha256(normaliseResumeCode('WXYZ-2345-6789')));
  assert.notEqual(fresh[0].resumeHash, sha256(normaliseResumeCode('ABCD-EFGH-JKLM')));
});

test('a newer code invalidates the previous magic link', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  const now = Date.parse('2026-11-29T12:00:00Z');
  const firstToken = newRecoveryToken();
  const secondToken = newRecoveryToken();
  const shared = { email: 'alex@example.com', phone: '', now, origin: 'https://www.posfincapital.com', store, rateHit: async () => true, send: async () => ({ ok: true, channels: ['email'] }) };
  await requestRecovery({ ...shared, token: firstToken, code: 'ABCD-EFGH-JKLM' });
  await requestRecovery({ ...shared, token: secondToken, code: 'EFGH-JKLM-NPQR' });
  const stale = await openRecovery({ token: firstToken, now: now + 1000, store });
  const current = await openRecovery({ token: secondToken, now: now + 1000, store, code: 'WXYZ-2345-6789' });
  assert.equal(stale.ok, false);
  assert.equal(current.ok, true);
  assert.equal(drafts[0].resumeHash, sha256(normaliseResumeCode('WXYZ-2345-6789')));
});

test('rate limits apply per IP and per contact and do not reveal a match', async () => {
  const drafts = [draft()];
  const store = createMemoryStore(drafts);
  let sent = 0;
  const send = async () => { sent += 1; return { ok: true, channels: ['email'] }; };
  const now = Date.parse('2026-11-29T12:00:00Z');
  const rateHit = limiter(now);
  const shared = { phone: '', now, origin: 'https://www.posfincapital.com', store, send, rateHit };
  const bodies = [];
  for (let i = 0; i < 4; i += 1) bodies.push(publicRecoverBody(await requestRecovery({ ...shared, email: 'alex@example.com' })));
  assert.equal(sent, 3);
  assert.equal(bodies[0].body.message, RECOVER_NEUTRAL);
  assert.equal(bodies[3].body.message, RECOVER_LIMITED);
  assert.equal(JSON.stringify(bodies[3]).includes('ABCD'), false);
  assert.equal(bodies[3].body.reference, undefined);

  const ipHit = createRecoveryRateLimiter({ limit: 3, now: () => now });
  const ipStore = createMemoryStore([
    draft(),
    draft({ id: 'two', emailNorm: 'sam@example.com', resumeHash: HASH_B }),
    draft({ id: 'three', emailNorm: 'jo@example.com', resumeHash: 'c'.repeat(64) }),
    draft({ id: 'four', emailNorm: 'pat@example.com', resumeHash: 'd'.repeat(64) }),
  ]);
  let ipSent = 0;
  const emails = ['alex@example.com', 'sam@example.com', 'jo@example.com', 'pat@example.com'];
  const ipBodies = [];
  for (const email of emails) {
    ipBodies.push(publicRecoverBody(await requestRecovery({
      email, phone: '', ip: '198.51.100.8', now, origin: 'https://www.posfincapital.com', store: ipStore,
      rateHit: ({ ip, emailNorm }) => ipHit(`ip:${ip}`) && ipHit(`email:${emailNorm}`),
      send: async () => { ipSent += 1; return { ok: true, channels: ['email'] }; },
    })));
  }
  assert.equal(ipSent, 3);
  assert.equal(ipBodies[3].body.message, RECOVER_LIMITED);

  const contactHit = createRecoveryRateLimiter({ limit: 3, now: () => now });
  let contactSent = 0;
  for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.4']) {
    await requestRecovery({
      email: 'alex@example.com', phone: '', ip, now, origin: 'https://www.posfincapital.com', store,
      rateHit: ({ ip: caller, emailNorm }) => contactHit(`ip:${caller}`) && contactHit(`email:${emailNorm}`),
      send: async () => { contactSent += 1; return { ok: true, channels: ['email'] }; },
    });
  }
  assert.equal(contactSent, 3);
});

test('rate-limit keys and the link origin do not carry the contact or a caller-supplied host', () => {
  const keys = recoveryRateKeys({ salt: 'salt', ip: '203.0.113.5', emailNorm: 'alex@example.com', phoneNorm: '7700900123' });
  assert.equal(keys.length, 3);
  assert.equal(keys.every((item) => item.limit === 3 && item.window === 3600), true);
  assert.equal(JSON.stringify(keys).includes('alex'), false);
  assert.equal(JSON.stringify(keys).includes('7700'), false);
  assert.equal(JSON.stringify(keys).includes('203.0.113.5'), false);
  assert.equal(clientIp({ 'x-forwarded-for': '198.51.100.4, 10.0.0.1' }), '198.51.100.4');
  assert.equal(recoveryOrigin({ FF_RECOVER_ORIGIN: 'https://evil.example', VERCEL_ENV: 'production' }), 'https://www.posfincapital.com');
  assert.equal(recoveryOrigin({ FF_RECOVER_ORIGIN: 'https://www.posfincapital.com', VERCEL_ENV: 'production' }), 'https://www.posfincapital.com');
  assert.equal(recoveryOrigin({ FF_RECOVER_ORIGIN: 'https://posfin-preview.vercel.app', VERCEL_ENV: 'preview' }), 'https://posfin-preview.vercel.app');
  assert.equal(recoveryOrigin({ FF_RECOVER_ORIGIN: 'https://posfin-preview.vercel.app', VERCEL_ENV: 'production' }), 'https://www.posfincapital.com');
});

test('the recovery migration is not applied by this change and only the service role can use it', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261129_factfind_recovery.sql', import.meta.url), 'utf8');
  assert.match(sql, /NOT APPLIED/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /force row level security/);
  assert.match(sql, /revoke all on pipeline\.factfind_recovery_tokens from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.factfind_recover_match\(text, text\) to service_role/);
  assert.match(sql, /grant execute on function public\.factfind_recover_open\(text, text\) to service_role/);
  assert.doesNotMatch(sql, /grant execute on function public\.factfind_recover_[a-z_]+\([^)]*\) to anon/);
  assert.match(sql, /token_hash text primary key/);
  assert.match(sql, /form_stage = 'partial'/);
  assert.match(sql, /email_norm/);
  assert.match(sql, /phone_norm/);
  assert.match(sql, /used_at is not null/);
  assert.match(sql, /expires_at <= now\(\)/);
  assert.match(sql, /set resume_hash/);
  assert.doesNotMatch(sql, /delete from pipeline\.web_leads/i);
  assert.doesNotMatch(sql, /drop table|truncate pipeline\.web_leads/i);
  const table = sql.slice(sql.indexOf('create table'), sql.indexOf(');'));
  assert.match(table, /token_hash text primary key/);
  assert.doesNotMatch(table, /\btoken text\b|\bresume_code\b|\bcode text\b/i);
});

test('email reuses the lead sender and SMS uses the Posfin Twilio number', async () => {
  assert.equal(recoverySendConfig({}).email.ok, false);
  assert.equal(recoverySendConfig({}).sms.ok, false);
  assert.equal(recoverySendConfig({
    RESEND_API_KEY: 're_test', LEAD_EMAIL_FROM: 'Posfin Capital <hello@posfincapital.com>',
  }).email.provider, 'resend');
  const calls = [];
  const fetcher = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return { ok: true, status: 200, json: async () => ({ id: 'msg_1' }) };
  };
  const sent = await sendRecoveryMessage({
    emailNorm: 'alex@example.com',
    e164: '+447700900123',
    code: 'ABCD-EFGH-JKLM',
    link: 'https://www.posfincapital.com/fact-find#recover=tokenvalue',
    tokenHash: 'c'.repeat(64),
    env: {
      RESEND_API_KEY: 're_test',
      LEAD_EMAIL_FROM: 'Posfin Capital <hello@posfincapital.com>',
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'auth-token',
    },
    fetcher,
  });
  assert.deepEqual(sent.channels, ['email', 'sms']);
  assert.match(calls[0].url, /api\.resend\.com\/emails/);
  assert.equal(calls[0].opts.headers['Idempotency-Key'], 'c'.repeat(64));
  const email = JSON.parse(calls[0].opts.body);
  assert.deepEqual(email.to, ['alex@example.com']);
  assert.match(email.text, /ABCD-EFGH-JKLM/);
  assert.match(email.text, /#recover=/);
  assert.match(calls[1].url, /api\.twilio\.com\/2010-04-01\/Accounts\/AC123\/Messages\.json/);
  const sms = new URLSearchParams(calls[1].opts.body);
  assert.equal(sms.get('From'), POSFIN_SMS_FROM);
  assert.equal(sms.get('To'), '+447700900123');
  assert.match(sms.get('Body'), /ABCD-EFGH-JKLM/);
  const missing = await sendRecoveryMessage({
    emailNorm: '', e164: '+447700900123', code: 'ABCD-EFGH-JKLM', link: 'https://www.posfincapital.com/fact-find#recover=t',
    tokenHash: 'd'.repeat(64), env: {}, fetcher,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.unconfigured, true);
  assert.equal(calls.length, 2);
});

test('the fact-find page asks for a forgotten code and the API stays neutral', async () => {
  const page = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  const form = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /Forgotten my code\?/);
  assert.match(page, /id="forgotPhone"/);
  assert.match(page, /id="forgotEmail"/);
  assert.match(page, /id="forgotSend"/);
  assert.ok(page.indexOf('searchParams.delete("resume")') < page.indexOf('src="/meta-pixel.js"'));
  assert.match(page, /posfin_ff_recover/);
  assert.match(form, /action:"recover"/);
  assert.match(form, /action:"open_recover"/);
  assert.match(form, /j\.message/);
  assert.doesNotMatch(form.slice(form.indexOf('async function sendForgotten'), form.indexOf('async function openForgotten')), /j\.code|answers/);

  const savedEnv = { ...process.env };
  const original = globalThis.fetch;
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => { logs.push(args.map(String).join(' ')); };
  const calls = [];
  Object.assign(process.env, {
    FF_BACKEND: 'leads',
    FF_SUPABASE_URL: 'http://127.0.0.1:9999',
    FF_SUPABASE_KEY: 'publishable-anon-test',
    FF_HASH_SALT: 'salt',
    FF_ALERT_SERVICE_KEY: 'service-role-test-key',
    LEAD_EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test',
    LEAD_EMAIL_FROM: 'Posfin Capital <hello@posfincapital.com>',
  });
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  delete process.env.GOOGLE_SA_B64;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  globalThis.fetch = async (url, opts) => {
    const target = String(url);
    const body = opts && typeof opts.body === 'string' && opts.body.startsWith('{') ? JSON.parse(opts.body) : {};
    calls.push({ target, body, key: opts && opts.headers && opts.headers.apikey });
    if (target.endsWith('/rpc/web_lead_rate_hit')) return { ok: true, json: async () => calls.filter((call) => call.target.endsWith('rate_hit')).length <= 6 };
    if (target.endsWith('/rpc/factfind_recover_match')) {
      const found = body.p_email === 'alex@example.com';
      return { ok: true, json: async () => (found ? { found: true, lead_id: '11111111-1111-4111-8111-111111111111', resume_hash: HASH } : { found: false }) };
    }
    if (target.endsWith('/rpc/factfind_recover_hold')) return { ok: true, json: async () => true };
    if (target.endsWith('/rpc/factfind_recover_commit')) return { ok: true, json: async () => true };
    if (target.endsWith('/rpc/factfind_recover_drop')) return { ok: true, json: async () => null };
    if (target.includes('api.resend.com')) return { ok: true, status: 200, json: async () => ({ id: 'msg' }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const run = async (body) => {
    let out;
    const res = { setHeader() {}, end(s) { out = JSON.parse(s); } };
    await handler({ method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9' }, body }, res);
    return { status: res.statusCode, body: out };
  };
  try {
    const hit = await run({ action: 'recover', email: 'Alex@Example.com', phone: '' });
    const miss = await run({ action: 'recover', email: 'nobody@example.com', phone: '' });
    assert.equal(hit.status, 200);
    assert.deepEqual(hit.body, miss.body);
    assert.equal(hit.body.message, RECOVER_NEUTRAL);
    assert.equal(hit.body.code, undefined);
    assert.equal(JSON.stringify(hit.body).includes('ABCD'), false);
    assert.equal(JSON.stringify(hit.body).includes(HASH), false);
    const resend = calls.find((call) => call.target.includes('api.resend.com'));
    assert.ok(resend);
    const mailed = resend.body;
    const mailedCode = mailed.text.match(/Resume code: ([A-Z0-9-]{14})/)[1];
    assert.equal(JSON.stringify(hit.body).includes(mailedCode), false);
    assert.equal(JSON.stringify(hit.body).includes('fact-find#recover'), false);
    assert.equal(logs.join('\n').includes('alex@example.com'), false);
    assert.equal(logs.join('\n').includes(mailedCode), false);
    assert.equal(calls.some((call) => call.target.endsWith('web_lead_rate_hit') && call.body.p_limit === 3 && call.body.p_window_secs === 3600), true);
    const matchCall = calls.find((call) => call.target.endsWith('factfind_recover_match') && call.body.p_email === 'alex@example.com');
    assert.equal(matchCall.key, 'service-role-test-key');
    const limitedFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/rpc/web_lead_rate_hit')) return { ok: true, json: async () => false };
      throw new Error('should not look up a draft once limited');
    };
    const limited = await run({ action: 'recover', email: 'alex@example.com' });
    assert.equal(limited.body.message, RECOVER_LIMITED);
    assert.equal(limited.body.code, undefined);
    globalThis.fetch = limitedFetch;
    const invalid = await run({ action: 'recover', email: 'nope', phone: '02079460000' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, undefined);
  } finally {
    globalThis.fetch = original;
    console.error = originalError;
    for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
    Object.assign(process.env, savedEnv);
  }
});
