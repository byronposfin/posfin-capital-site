import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleCockpit } from '../api/staff-cockpit.js';
import { handleLenderIntel } from '../api/lender-intel.js';
import { mintPreviewSession, resetSharedPreviewStore } from '../lib/cockpit-store.js';
import { lenderIntelEnabled } from '../lib/lender-intel-flag.js';
import {
  acceptsGradeII, buildIntelView, isGradeIRow, loadLenderIntel, mentionsGradeI, sampleDirectory, sampleRows,
} from '../lib/lender-intel.js';

const NOW = '2026-11-30T12:00:00.000Z';
const BASE = {
  COCKPIT_SOURCE: 'preview',
  COCKPIT_AUTH: 'preview',
  COCKPIT_PREVIEW_PASSWORD: 'preview-desk',
};
const ON = { ...BASE, FEATURE_LENDER_INTEL: 'on' };

function response() {
  const headers = {};
  const res = {
    headers,
    body: '',
    status: 0,
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
    getHeader(name) { return headers[name.toLowerCase()]; },
    end(body) { this.body = body || ''; },
  };
  Object.defineProperty(res, 'statusCode', { set(value) { res.status = value; }, get() { return res.status; } });
  return res;
}

function cookie(env = ON) {
  return `pf_staff=${encodeURIComponent(mintPreviewSession(env))}`;
}

async function call({ method = 'GET', query = {}, body = {}, env = ON, session = true, fetchImpl, extraCookie = '' } = {}) {
  const res = response();
  const req = {
    method,
    url: '/staff/cockpit/lender-intel',
    query,
    headers: { cookie: session ? `${cookie(env)}${extraCookie}` : '' },
    body,
  };
  await handleLenderIntel(req, res, { env, now: NOW, fetch: fetchImpl || (async () => { throw new Error('network'); }) });
  return { status: res.status, body: res.body, headers: res.headers };
}

function viewOf(rows, directory, query = {}, clock = {}) {
  return buildIntelView({ source: 'fixtures', rows, directory, warning: '' }, query, { now: NOW, ...clock });
}

test('the flag stays off in production unless it is switched on', () => {
  assert.equal(lenderIntelEnabled({}), false);
  assert.equal(lenderIntelEnabled({ VERCEL_ENV: 'production' }), false);
  assert.equal(lenderIntelEnabled({ VERCEL_ENV: 'preview' }), true);
  assert.equal(lenderIntelEnabled({ VERCEL_ENV: 'preview', FEATURE_LENDER_INTEL: 'off' }), false);
  assert.equal(lenderIntelEnabled({ VERCEL_ENV: 'production', FEATURE_LENDER_INTEL: 'on' }), true);
});

test('Grade I is not confused with Grade II, and conditions are separate', () => {
  assert.equal(mentionsGradeI('We do not lend on Grade I listed buildings.'), true);
  assert.equal(mentionsGradeI('we do not lend on GI listed buildings'), true);
  assert.equal(mentionsGradeI('unable to finance assets that are G1 listed'), true);
  assert.equal(mentionsGradeI('Grade II listed only'), false);
  assert.equal(acceptsGradeII('As we can only lend on Grade II listed, not Grade I.'), true);
  assert.equal(acceptsGradeII("We don't have an appetite to fund Grade 1 listed buildings. Generally Grade 2 listed buildings are ok dependent upon use."), true);
  assert.equal(acceptsGradeII('Grade I and Grade II listed properties being offered as security are outside of policy.'), false);
  assert.equal(acceptsGradeII('No Grade I or Grade II listed.'), false);
  assert.equal(acceptsGradeII('Declined the file (Grade I castle + Grade II manor) - no reason stated.'), false);
  const sample = viewOf(sampleRows(NOW), sampleDirectory());
  assert.deepEqual(sample.gradeI.map((item) => item.lender), [
    'Harbour Gate Capital', 'Marsh and Grey', 'North Pier Lending', 'West Arch Capital',
  ]);
  assert.deepEqual(sample.gradeII.map((item) => item.lender), ['North Pier Lending', 'West Arch Capital']);
  assert.equal(sample.gradeI.some((item) => item.href.includes('/placed/')), true);
  assert.equal(sample.gradeI.find((item) => item.lender === 'West Arch Capital').href, '');
});

test('flag off leaves the cockpit nav unchanged and the route closed', async () => {
  resetSharedPreviewStore();
  const board = response();
  await handleCockpit({
    method: 'GET',
    url: '/staff/cockpit',
    query: {},
    headers: { cookie: cookie(BASE) },
  }, board, { env: BASE, now: NOW, fetch: async () => { throw new Error('network'); } });
  assert.equal(board.status, 200);
  assert.equal(board.body.includes('/staff/cockpit/lender-intel'), false);
  assert.match(board.body, /Stage-2 spine<\/a><a href="\/staff\/cockpit\?view=lizzy"/);
  const closed = await call({ env: BASE });
  assert.equal(closed.status, 404);
  assert.match(closed.body, /switched off/);
});

test('the sample desk shows the Grade I panel, the new strip, and a lender table', async () => {
  const anon = await call({ session: false });
  assert.equal(anon.status, 401);
  const page = await call();
  assert.equal(page.status, 200);
  assert.match(page.body, /data-state="sample"/);
  assert.match(page.body, /data-panel="grade-i"/);
  assert.match(page.body, /Grade I listed: will NOT lend/);
  assert.match(page.body, /We do not lend on Grade I listed buildings\./);
  assert.match(page.body, /ada\.north@example\.invalid/);
  assert.match(page.body, /2026-11-29 09:15 CET/);
  assert.match(page.body, /data-panel="grade-ii"/);
  assert.match(page.body, /Grade II accepted with conditions/);
  assert.match(page.body, /data-panel="fresh"/);
  assert.match(page.body, /New since last visit \/ last 7 days/);
  assert.match(page.body, /data-fresh="LR-SAMPLE-001"/);
  assert.equal(page.body.includes('data-fresh="FB-SAMPLE-001"'), false);
  assert.match(page.body, /data-lender="Harbour Gate Capital"/);
  assert.match(page.body, /4 restrictions|1 restriction|restrictions/);
  assert.match(page.body, /Maximum 65% LTV/);
  assert.match(page.body, /href="\/staff\/cockpit\/lender-intel\/placed\/11111111-1111-4111-8111-111111111111"/);
  assert.match([].concat(page.headers['set-cookie']).join('\n'), /pf_lender_seen=/);
  assert.match(page.headers['cache-control'], /no-store/);
  assert.equal(page.body.includes('service_role'), false);

  const table = (html) => [...html.matchAll(/<details\b[\s\S]*?<\/details>/g)].map((item) => item[0]).join('\n');
  const listed = table((await call({ query: { category: 'listed' } })).body);
  assert.match(listed, /data-lender="Harbour Gate Capital"/);
  assert.equal(listed.includes('Level Lending'), false);
  const castle = table((await call({ query: { case: 'TEST-CASTLE' } })).body);
  assert.match(castle, /Harbour Gate Capital/);
  assert.match(castle, /Level Lending/);
  assert.equal(castle.includes('Field'), false);
  const found = table((await call({ query: { q: 'pier' } })).body);
  assert.match(found, /North Pier Lending/);
  assert.match(found, /Field &amp; Co/);
  assert.equal(found.includes('County Bridge'), false);

  const again = await call({ extraCookie: '; pf_lender_seen=2026-11-20T12%3A00%3A00.000Z' });
  assert.match(again.body, /Since your last visit/);
  assert.match(again.body, /data-fresh="LR-SAMPLE-008"/);
  assert.match(again.body, /data-reason="visit"/);
});

test('blocked names and fee figures are not shown', async () => {
  const rows = [{
    id: 'LR-SAMPLE-FEE',
    response_date: '2026-11-29 10:00 CET',
    case_name: 'TEST-CASTLE',
    lender: 'Sample Fee Desk',
    contact: 'fees@example.invalid',
    stage: 'Recorded',
    category: 'Fees',
    lender_statement: 'Arrangement fee is £1,250 and 2%. CIFAS Glenhawk KPC must not appear.',
    what_it_tells_us: 'Monitoring surveyor fees (c. £30k) belong in the stack.',
    change_made: '',
    status: 'Recorded',
    rule_derived: 'Broker fee 1.5%.',
    created_at: NOW,
  }, {
    id: 'LR-SAMPLE-LTV',
    response_date: '2026-11-29 10:05 CET',
    case_name: 'TEST-CASTLE',
    lender: 'Sample Size Desk',
    contact: 'size@example.invalid',
    category: 'LTV',
    lender_statement: 'Maximum 70% LTV.',
    created_at: NOW,
  }];
  const view = viewOf(rows, []);
  const { renderIntelPage } = await import('../lib/lender-intel-html.js');
  const html = renderIntelPage(view);
  assert.equal(/\bCIFAS\b|\bGlenhawk\b|\bKPC\b/.test(html), false);
  assert.equal(html.includes('£1,250'), false);
  assert.equal(html.includes('£30k'), false);
  assert.equal(html.includes('2%'), false);
  assert.equal(html.includes('1.5%'), false);
  assert.match(html, /70% LTV/);
  assert.match(html, /\[withheld\]/);
  assert.equal(isGradeIRow(rows[0]), false);
});

test('a staff token reads the proposed RPC and never falls back to samples', async () => {
  const calls = [];
  const book = {
    responses: [{
      id: 'LR-20261130-001',
      response_date: '2026-11-30 09:00 CET',
      case_name: 'TEST-LIVE',
      lender: 'Harbour Gate Capital',
      contact: 'ada.north@example.invalid',
      category: 'Listed status',
      lender_statement: 'We do not lend on Grade I listed buildings.',
      what_it_tells_us: 'No Grade I listed.',
      created_at: NOW,
    }],
    directory: [{
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Harbour Gate Capital',
      website: 'https://example.invalid/harbour-gate',
      lender_type: 'Bridge',
      broka_listing: 'Listed',
      notes: 'do not show this note',
    }],
  };
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return { ok: true, status: 200, text: async () => JSON.stringify(book) };
  };
  const env = {
    ...ON,
    VERCEL_ENV: 'preview',
    STAFF_AUTH_MODE: 'supabase',
    STAFF_SUPABASE_URL: 'https://example.test',
    STAFF_SUPABASE_ANON_KEY: 'anon-key',
    FF_ALERT_SERVICE_KEY: 'service-key-secret',
  };
  const loaded = await loadLenderIntel(env, fetchImpl, 'user-access', NOW);
  assert.equal(loaded.source, 'live');
  assert.equal(loaded.rows.length, 1);
  const rpc = calls[0];
  assert.match(rpc.url, /\/rest\/v1\/rpc\/staff_lender_intel$/);
  assert.equal(rpc.options.cache, 'no-store');
  assert.equal(rpc.options.headers.apikey, 'anon-key');
  assert.equal(rpc.options.headers.Authorization, 'Bearer user-access');
  assert.equal(rpc.options.headers['Accept-Profile'], 'pipeline');
  assert.equal(JSON.stringify(calls).includes('service-key-secret'), false);

  const page = await call({
    env,
    session: true,
    fetchImpl,
    extraCookie: '',
  });
  // The preview cookie is not a staff access token, so the supabase mode refuses it.
  assert.equal(page.status, 401);

  const authed = response();
  await handleLenderIntel({
    method: 'GET',
    url: '/staff/cockpit/lender-intel',
    query: {},
    headers: { cookie: 'pf_staff=sb1.user-access' },
  }, authed, {
    env,
    now: NOW,
    fetch: async (url, options = {}) => {
      const target = String(url);
      if (target.includes('/auth/v1/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ email: 'chris.shipton@posfincapital.com' }) };
      if (target.includes('/rpc/staff_caller')) return { ok: true, status: 200, text: async () => JSON.stringify([{ email: 'chris.shipton@posfincapital.com', seat_code: 'chris', role: 'case_owner' }]) };
      if (target.includes('/rpc/staff_lender_intel')) return { ok: true, status: 200, text: async () => JSON.stringify(book) };
      return { ok: false, status: 500, text: async () => '' };
    },
  });
  assert.equal(authed.status, 200);
  assert.match(authed.body, /data-state="live"/);
  assert.match(authed.body, /Grade I listed: will NOT lend/);
  assert.equal(authed.body.includes('do not show this note'), false);
  assert.equal(authed.body.includes('service-key-secret'), false);

  const placed = response();
  await handleLenderIntel({
    method: 'GET',
    url: '/staff/cockpit/lender-intel/placed/11111111-1111-4111-8111-111111111111',
    query: { placed: '11111111-1111-4111-8111-111111111111' },
    headers: { cookie: 'pf_staff=sb1.user-access' },
  }, placed, {
    env,
    now: NOW,
    fetch: async (url) => {
      const target = String(url);
      if (target.includes('/auth/v1/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ email: 'chris.shipton@posfincapital.com' }) };
      if (target.includes('/rpc/staff_caller')) return { ok: true, status: 200, text: async () => JSON.stringify([{ email: 'chris.shipton@posfincapital.com', seat_code: 'chris', role: 'case_owner' }]) };
      if (target.includes('/rpc/staff_lender_intel')) return { ok: true, status: 200, text: async () => JSON.stringify(book) };
      return { ok: false, status: 500, text: async () => '' };
    },
  });
  assert.equal(placed.status, 200);
  assert.match(placed.body, /data-placed="11111111-1111-4111-8111-111111111111"/);
  assert.match(placed.body, /PLACED lender directory/);
  assert.equal(placed.body.includes('do not show this note'), false);

  const pending = await loadLenderIntel(env, async () => ({ ok: false, status: 404, text: async () => JSON.stringify({ code: 'PGRST202', message: 'missing' }) }), 'user-access', NOW);
  assert.equal(pending.source, 'pending');
  assert.equal(pending.rows.length, 0);
  assert.match(pending.warning, /20261130_staff_lender_intel\.sql/);
  assert.match(pending.warning, /not substituted/);

  const production = await loadLenderIntel({ ...env, VERCEL_ENV: 'production' }, async () => { throw new Error('network'); }, '', NOW);
  assert.equal(production.source, 'unavailable');
  assert.equal(production.rows.length, 0);
});

test('the proposed SQL is marked do not apply and uses the staff caller', () => {
  const sql = readFileSync(new URL('../supabase/proposed/20261130_staff_lender_intel.sql', import.meta.url), 'utf8');
  assert.match(sql, /DO NOT APPLY/);
  assert.match(sql, /pipeline\.staff_caller\(\)/);
  assert.match(sql, /security definer/);
  assert.match(sql, /revoke all on function pipeline\.staff_lender_intel\(\) from public, anon/);
  assert.match(sql, /grant execute on function pipeline\.staff_lender_intel\(\) to authenticated/);
  assert.match(sql, /revoke all on table public\.lender_responses from public, anon, authenticated/);
  assert.doesNotMatch(sql, /grant execute on function pipeline\.staff_lender_intel\(\) to service_role/);
  assert.equal(/service_role_key|sb_secret|BEGIN PRIVATE/i.test(sql), false);
  const route = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.match(route, /\/staff\/cockpit\/lender-intel\/placed\/:id/);
  assert.match(route, /\/staff\/cockpit\/lender-intel/);
  const source = [
    readFileSync(new URL('../api/lender-intel.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../lib/lender-intel.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.equal(source.includes('service_role'), false);
  assert.equal(source.includes('FF_ALERT_SERVICE_KEY'), false);
});
