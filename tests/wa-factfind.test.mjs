import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { blankState, receive, staffAssist, suggestedText } from '../lib/wa-factfind/engine.js';
import { adDestination, FIRM_LINE, OFFICE_DISPLAY, WARNING_LINE } from '../lib/wa-factfind/copy.js';
import { autosendEnabled } from '../lib/wa-factfind/flags.js';
import { equityFromPreLor, engagementHigh, planEffects } from '../lib/wa-factfind/equity.js';
import { factfindPath, hashToken, linkMatches, nameSlug, newToken, tokenOk } from '../lib/wa-factfind/links.js';
import { deliver, signatureOk, verifySubscription } from '../lib/wa-factfind/whatsapp.js';
import { applyPosted, renderLinkPage } from '../lib/wa-factfind/page.js';
import { callOffer, requestCall } from '../lib/wa-factfind/call.js';
import webhook from '../api/wa-factfind.js';
import assist from '../api/wa-factfind-assist.js';
import linkHandler from '../api/wa-factfind-link.js';

const ctxFor = (token) => ({
  demoUrl: 'https://posfincapital.com/fact-find-demo',
  linkFor: (name) => `https://posfincapital.com${factfindPath(name, token)}`,
});

function say(state, text, extra = {}, ctx = ctxFor('A'.repeat(43))) {
  return receive(state, { text, ...extra }, ctx);
}

test('ads are click-to-WhatsApp only, with no split and no website redirect', () => {
  const ad = adDestination();
  assert.equal(ad.channel, 'whatsapp');
  assert.equal(ad.split, false);
  assert.equal(ad.websiteRedirect, false);
  assert.equal(ad.url, 'https://wa.me/447376630658');
});

test('autosend stays off unless the flag is explicitly on', () => {
  assert.equal(autosendEnabled({}), false);
  assert.equal(autosendEnabled({ FEATURE_WA_FACTFIND_AUTOSEND: '' }), false);
  assert.equal(autosendEnabled({ FEATURE_WA_FACTFIND_AUTOSEND: 'off' }), false);
  assert.equal(autosendEnabled({ FEATURE_WA_FACTFIND_AUTOSEND: 'false' }), false);
  assert.equal(autosendEnabled({ FEATURE_WA_FACTFIND_AUTOSEND: 'on' }), true);
  assert.equal(autosendEnabled({ FEATURE_WA_FACTFIND_AUTOSEND: 'true' }), true);
});

test('Cloud API send does nothing while autosend is off', async () => {
  let called = false;
  const result = await deliver({
    env: { FEATURE_WA_FACTFIND_AUTOSEND: 'off', WA_ACCESS_TOKEN: 'test-token', WA_PHONE_NUMBER_ID: '123' },
    fetcher: async () => { called = true; return { ok: true }; },
    to: '447700900000',
    body: 'Hello',
  });
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'autosend_off');
  assert.equal(called, false);
});

test('opening turn asks the fact find, with the signed-off disclosure and no menu', () => {
  const result = say(blankState(), 'Hi');
  const text = suggestedText(result.replies);
  const factFind = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  assert.match(factFind, new RegExp(WARNING_LINE));
  assert.match(factFind, /FCA FRN 913022/);
  assert.match(text, new RegExp(FIRM_LINE));
  assert.match(text, new RegExp(WARNING_LINE));
  assert.match(text, /What is your full name/);
  assert.doesNotMatch(text, /which option|reply 1|website or whatsapp|50\/50|\bfee\b/i);
  assert.doesNotMatch(text, /\/case\//);
  assert.equal(result.state.answers.full_name, undefined);
});

test('answers are captured one or two at a time onto the web fact-find fields', () => {
  const token = newToken();
  let state = blankState();
  state = say(state, 'Alex Morgan', {}, ctxFor(token)).state;
  assert.equal(state.answers.full_name, 'Alex Morgan');
  assert.equal(state.slug, 'alex');
  const contact = say(state, 'alex@example.com and 07700900000');
  assert.equal(contact.state.answers.email, 'alex@example.com');
  assert.equal(contact.state.answers.phone, '07700900000');
  const property = say(contact.state, 'SW1A 1AA, worth about 400k');
  assert.equal(property.state.answers.security_postcode, 'SW1A 1AA');
  assert.equal(property.state.answers.property_value, 400000);
  const loan = say(property.state, '80000 to refinance');
  assert.equal(loan.state.answers.loan_amount, 80000);
  assert.equal(loan.state.answers.purpose, 'Refinance / repay existing lender');
  const when = say(loan.state, 'As soon as possible');
  assert.equal(when.state.answers.timescale, 'As soon as possible');
  const mortgage = say(when.state, '180k and up to date');
  assert.equal(mortgage.state.answers.first_charge_balance, 180000);
  assert.equal(mortgage.state.answers.first_charge_status, 'Up to date');
  const home = say(mortgage.state, 'Yes, it is my home');
  assert.equal(home.state.answers.home_same_as_security, 'Yes');
  assert.match(suggestedText(home.replies), new RegExp(WARNING_LINE));
  const consent = say(home.state, 'Yes');
  assert.equal(consent.state.answers.contact_consent, true);
  assert.match(suggestedText(consent.replies), /passport/i);
  assert.doesNotMatch(suggestedText(consent.replies), /\/case\//);
  const passport = say(consent.state, '', { media: 'image' });
  assert.equal(passport.state.passport, 'received');
  assert.match(suggestedText(passport.replies), /portal opens once we have confirmed your passport/i);
  assert.doesNotMatch(suggestedText(passport.replies), /\/case\//);
  assert.match(suggestedText(state && say(blankState(), 'Alex Morgan', {}, ctxFor(token)).replies), /fact-find-demo/);
});

test('token links are slugged, unguessable, and rejected when the name does not match', () => {
  const token = newToken();
  const other = newToken();
  assert.equal(tokenOk(token), true);
  assert.equal(tokenOk('short'), false);
  assert.equal(tokenOk('alex'), false);
  assert.notEqual(token, other);
  assert.equal(hashToken(token).length, 64);
  assert.notEqual(hashToken(token), hashToken(other));
  assert.equal(nameSlug('Alex Morgan'), 'alex');
  assert.equal(factfindPath('Alex Morgan', token), `/f/alex/${token}`);
  const session = { slug: 'alex', tokenHash: hashToken(token) };
  assert.equal(linkMatches(session, 'alex', token), true);
  assert.equal(linkMatches(session, 'sam', token), false);
  assert.equal(linkMatches(session, 'alex', other), false);
  assert.equal(linkMatches(session, 'alex', 'not-a-token'), false);
});

test('pre-LOR equity and a fast reply open the hot lane once', () => {
  const quiet = equityFromPreLor({ answers: { property_value: 400000 } });
  assert.equal(quiet.known, false);
  const equity = equityFromPreLor({
    answers: { property_value: 400000, first_charge_balance: 180000, first_charge_status: 'Up to date' },
    epc: { status: 'matched' },
  });
  assert.equal(equity.positive, true);
  assert.equal(equity.source, 'stated');
  assert.equal(equity.epcMatched, true);
  const avm = equityFromPreLor({
    answers: { property_value: 100000, first_charge_status: 'No mortgage' },
    avm: { status: 'ok', kind: 'avm', estimate: 450000 },
  });
  assert.equal(avm.source, 'avm');
  assert.equal(avm.value, 450000);
  const indicative = equityFromPreLor({
    answers: {},
    avm: { status: 'ok', kind: 'indicative', estimate: 450000 },
  });
  assert.equal(indicative.known, false);
  const underwater = equityFromPreLor({
    answers: { property_value: 200000, first_charge_balance: 250000, first_charge_status: 'Up to date' },
  });
  assert.equal(underwater.positive, false);
  const state = {
    inboundCount: 6,
    callAccepted: false,
    answers: { full_name: 'Alex Morgan', security_postcode: 'SW1A 1AA', property_value: 400000, loan_amount: 80000, timescale: 'As soon as possible', first_charge_status: 'Up to date', first_charge_balance: 180000 },
  };
  assert.equal(engagementHigh(state), true);
  assert.equal(engagementHigh({ ...state, inboundCount: 1 }), false);
  const hot = planEffects({ hotAlerted: false }, state, equity);
  assert.equal(hot.hot, true);
  assert.equal(planEffects({ hotAlerted: true }, state, equity).hot, false);
  assert.equal(planEffects({ hotAlerted: false }, state, underwater).hot, false);
});

test('a call request uses the bridge when configured, otherwise the tap-to-call task', async () => {
  const offer = callOffer();
  assert.equal(offer.display, '07365 587773');
  assert.equal(offer.officeDisplay, OFFICE_DISPLAY);
  const session = { id: 'sess', reference: 'POSFIN-WEB-ABC234', state: { answers: { phone: '07700900000' } } };
  let called = false;
  const offline = await requestCall({ env: {}, fetcher: async () => { called = true; return { ok: true }; }, session });
  assert.equal(offline.requested, false);
  assert.equal(offline.reason, 'no_bridge');
  assert.equal(offline.task.priority, 'p2');
  assert.equal(called, false);
  const online = await requestCall({
    env: { GROK_VOICE_BRIDGE_URL: 'https://bridge.example/call' },
    fetcher: async (url) => { assert.equal(url, 'https://bridge.example/call'); return { ok: true }; },
    session,
  });
  assert.equal(online.requested, true);
  assert.equal(online.reason, 'bridge');
});

test('staff assist returns the next message and does not send it', () => {
  const assisted = staffAssist(blankState(), { text: 'Hello' }, ctxFor(newToken()));
  assert.equal(assisted.sent, false);
  assert.equal(assisted.delivery, 'staff');
  assert.match(assisted.suggested, /What is your full name/);
});

test('the private page shows filled answers, open questions, and the disclosure', () => {
  const html = renderLinkPage({
    slug: 'alex',
    token: 'B'.repeat(43),
    state: { passport: 'pending', answers: { full_name: 'Alex Morgan', property_value: 400000 } },
  });
  assert.match(html, /Alex Morgan/);
  assert.match(html, /£400,000/);
  assert.match(html, new RegExp(FIRM_LINE));
  assert.match(html, new RegExp(WARNING_LINE));
  assert.match(html, /Date of birth/);
  assert.match(html, /Passport photo still needed/);
  assert.doesNotMatch(html, /\bfee\b|\/case\//i);
  const saved = applyPosted({ full_name: 'Alex Morgan' }, { exit_plan: 'Sale of the security property (preferred)', applicant_dob: '1980-01-02' });
  assert.equal(saved.full_name, 'Alex Morgan');
  assert.equal(saved.exit_plan, 'Sale of the security property (preferred)');
  assert.equal(saved.applicant_dob, '1980-01-02');
});

test('the demo page is the short walkthrough, not an application', () => {
  const html = readFileSync(new URL('../engine/fact-find-demo.html', import.meta.url), 'utf8');
  assert.match(html, new RegExp(FIRM_LINE));
  assert.match(html, new RegExp(WARNING_LINE));
  assert.match(html, /Still open/);
  assert.match(html, /not an application/i);
  assert.match(html, /✓ Filled in/);
  assert.match(html, /Example only, not a real client/);
  assert.doesNotMatch(html, /\bfee\b/i);
  assert.doesNotMatch(html, /Alex|example\.com|SW1A|£/);
});

function response() {
  const res = { statusCode: 0, body: '', headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body == null ? '' : String(body); } };
  return res;
}

test('webhook verifies, captures, and does not call Graph while autosend is off', async () => {
  const secret = 'test-secret';
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: 'm1', from: '447700900000', type: 'text', text: { body: 'Hi' } }] } }] }] });
  const sig = `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
  const urls = [];
  const fetcher = async (url) => {
    urls.push(String(url));
    if (String(url).includes('graph.facebook.com')) throw new Error('must not send');
    if (String(url).includes('wa_id=eq.')) return { ok: true, json: async () => [] };
    return { ok: true, json: async () => [{ id: 'sess', wa_id: '447700900000', token: 't'.repeat(43), token_hash: 'a'.repeat(64), slug: 'lead', state: {}, message_ids: ['m1'], reference: 'POSFIN-WEB-ABC234', resume_hash: 'b'.repeat(64) }] };
  };
  const env = { WA_APP_SECRET: secret, WA_VERIFY_TOKEN: 'verify-me', FEATURE_WA_FACTFIND_AUTOSEND: 'off', WA_ACCESS_TOKEN: 'test-token', WA_PHONE_NUMBER_ID: '123' };
  const cfg = { urlOk: true, url: 'http://127.0.0.1:9', anon: '', service: 'service-role-test', fetcher };
  const challenge = response();
  await webhook({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': 'abc' }, headers: {} }, challenge, { env, cfg, fetcher });
  assert.equal(challenge.statusCode, 200);
  assert.equal(challenge.body, 'abc');
  const res = response();
  await webhook({ method: 'POST', headers: { 'x-hub-signature-256': sig }, rawBody: raw }, res, { env, cfg, fetcher });
  assert.equal(res.statusCode, 200);
  assert.equal(urls.some((url) => url.includes('graph.facebook.com')), false);
  assert.equal(signatureOk(raw, 'sha256=deadbeef', secret), false);
  assert.equal(verifySubscription({ mode: 'subscribe', token: 'nope', challenge: 'abc', expected: 'verify-me' }).ok, false);
});

test('staff assist endpoint never marks a message sent', async () => {
  const res = response();
  await assist({
    method: 'POST',
    headers: { accept: 'application/json' },
    body: { wa: '07700900000', text: 'Hi', format: 'json' },
  }, res, { allow: async () => true, env: { FEATURE_WA_FACTFIND_AUTOSEND: 'on' }, cfg: { service: '', anon: '' }, fetcher: async () => { throw new Error('must not fetch'); } });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.sent, false);
  assert.equal(body.autosend, false);
  assert.match(body.suggested, /What is your full name/);
});

test('a mismatched smart-link slug is not found', async () => {
  const token = newToken();
  const row = {
    id: 'sess', wa_id: '447700900000', token, token_hash: hashToken(token), slug: 'alex',
    state: { answers: { full_name: 'Alex Morgan' }, passport: 'pending' }, message_ids: [],
    reference: 'POSFIN-WEB-ABC234', resume_hash: 'c'.repeat(64),
  };
  const fetcher = async () => ({ ok: true, json: async () => [row] });
  const cfg = { urlOk: true, url: 'http://127.0.0.1:9', anon: '', service: 'service-role-test', fetcher };
  const bad = response();
  await linkHandler({ method: 'GET', query: { slug: 'sam', token }, headers: {} }, bad, { cfg, env: {} });
  assert.equal(bad.statusCode, 404);
  const good = response();
  await linkHandler({ method: 'GET', query: { slug: 'alex', token }, headers: {} }, good, { cfg, env: {} });
  assert.equal(good.statusCode, 200);
  assert.match(good.body, /Alex Morgan/);
  assert.match(good.body, new RegExp(FIRM_LINE));
});
