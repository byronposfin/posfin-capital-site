import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { handleCommandDashboard } from '../api/command-dashboard.js';
import { readGrokUsageFile } from '../api/_grok-usage/load.js';
import { loadGrokUsage, percentLabel, presentGrokUsage } from '../lib/grok-usage.js';
import { seatByCode } from '../lib/staff-seats.js';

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

function json(status, body) {
  const text = body == null ? '' : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => body };
}

function envFor() {
  return {
    STAFF_AUTH_MODE: 'supabase',
    VERCEL_ENV: 'production',
    STAFF_SUPABASE_URL: 'https://example.test',
    SUPABASE_URL: 'https://example.test',
    STAFF_SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
  };
}

function harness(seat) {
  const email = seatByCode(seat).email;
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    const headers = options.headers || {};
    calls.push({ url: target, method: options.method || 'GET' });
    if (target.includes('/auth/v1/user')) {
      if (headers.apikey !== 'anon-key') return json(401, {});
      return json(200, { email });
    }
    if (target.includes('/rpc/staff_caller')) return json(200, [{ email, seat_code: seat, role: seat === 'byron' ? 'principal' : 'case_owner' }]);
    return json(404, { message: 'unexpected' });
  };
  return { calls, fetchImpl };
}

async function call(method, seat, { query = {}, cookie = true } = {}) {
  const bag = harness(seat || 'byron');
  const params = new URLSearchParams(query);
  const req = {
    method,
    url: `/api/command-dashboard${params.toString() ? `?${params}` : ''}`,
    query,
    headers: cookie ? { cookie: `pf_staff=${encodeURIComponent('sb1.staff-access-token')}` } : {},
  };
  const res = response();
  await handleCommandDashboard(req, res, { env: envFor(), fetch: bag.fetchImpl });
  return { res, ...bag };
}

function parsed(res) {
  return JSON.parse(res.body || '{}');
}

test('the snapshot is the hand-maintained Grok Bot usage record', () => {
  const file = readGrokUsageFile();
  assert.equal(file.schema, 'posfin.grok-bot-usage.v1');
  assert.equal(file.updated_at, '2026-11-29T11:59:00+01:00');
  assert.equal(file.updated_label, '29 Nov 2026 11:59 Paris');
  assert.equal(file.plan.name, 'Ultra');
  assert.equal(file.plan.weekly_limit_used_percent, 93.8);
  assert.equal(file.plan.remaining_percent, 6.2);
  assert.equal(file.plan.resets_at, '2026-12-04T10:48:00+01:00');
  assert.equal(file.plan.resets_label, 'Friday 4 December 2026 at 10:48 Paris time');
  assert.equal(file.plan.on_demand, false);
  assert.equal(file.plan.on_demand_note, 'managed by team admin');
  assert.equal(file.trend.label, '7-day share trend');
  assert.deepEqual(file.trend.days.map((day) => [day.date, day.percent, day.so_far === true]), [
    ['2026-11-25', 16, false],
    ['2026-11-26', 38, false],
    ['2026-11-27', 28, false],
    ['2026-11-28', 14, false],
    ['2026-11-29', 4, true],
  ]);
  const source = readFileSync(new URL('../api/_grok-usage/snapshot.json', import.meta.url), 'utf8');
  assert.equal(/sk-|eyJ|service_role|api[_-]?key/i.test(source), false);
});

test('labels name the plan, the reset and the so-far day', () => {
  assert.equal(percentLabel(93.8), '93.8%');
  assert.equal(percentLabel(6.2), '6.2%');
  assert.equal(percentLabel(16), '16%');
  const view = loadGrokUsage();
  assert.equal(view.plan_name, 'Ultra');
  assert.equal(view.used_label, '93.8%');
  assert.equal(view.remaining_label, '6.2%');
  assert.equal(view.resets_at, '2026-12-04T10:48:00+01:00');
  assert.equal(view.resets_label, 'Friday 4 December 2026 at 10:48 Paris time');
  assert.equal(view.on_demand, false);
  assert.equal(view.on_demand_label, 'Off (managed by team admin)');
  assert.equal(view.updated_label, '29 Nov 2026 11:59 Paris');
  assert.equal(view.trend_label, '7-day share trend');
  assert.deepEqual(view.days.map((day) => day.label), ['Wed 25 Nov', 'Thu 26 Nov', 'Fri 27 Nov', 'Sat 28 Nov', 'Sun 29 Nov']);
  assert.equal(view.days.at(-1).so_far, true);
  assert.equal(view.days.at(-1).percent_label, '4%');
  const derived = presentGrokUsage({
    plan: { weekly_limit_used_percent: 10, resets_at: '2026-12-04T10:48:00+01:00' },
    trend: { days: [{ date: '2026-11-29', percent: 4 }] },
  });
  assert.equal(derived.remaining_label, '90%');
  assert.throws(() => presentGrokUsage({ plan: { weekly_limit_used_percent: 10 } }), /snapshot/);
});

test('only the admin seat can read Grok Bot usage', async () => {
  const anon = await call('GET', 'byron', { query: { action: 'grok-usage' }, cookie: false });
  assert.equal(anon.res.status, 401);

  const jess = await call('GET', 'jess', { query: { action: 'grok-usage' } });
  assert.equal(jess.res.status, 403);
  assert.equal(parsed(jess.res).error, 'Grok Bot usage is limited to the admin seat.');
  assert.equal(JSON.stringify(parsed(jess.res)).includes('93.8'), false);

  const byron = await call('GET', 'byron', { query: { action: 'grok-usage' } });
  assert.equal(byron.res.status, 200);
  const body = parsed(byron.res);
  assert.equal(body.plan_name, 'Ultra');
  assert.equal(body.used_percent, 93.8);
  assert.equal(byron.calls.some((item) => item.url.includes('service-role-test')), false);

  const staffPage = await call('GET', 'jess', { query: { view: 'page' } });
  assert.equal(staffPage.res.body.includes('data-tab="grok"'), false);
  assert.match(staffPage.res.body, /data-admin="0"/);
  const adminPage = await call('GET', 'byron', { query: { view: 'page' } });
  assert.match(adminPage.res.body, /data-tab="grok"/);
  assert.match(adminPage.res.body, />Grok Bot usage</);
  assert.match(adminPage.res.body, /data-admin="1"/);
  assert.match(adminPage.res.body, /data-tab="finance"/);
});

test('the admin panel renders the limit, the countdown and the share bars', async () => {
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../staff/command-app.js', import.meta.url))]);
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../lib/grok-usage.js', import.meta.url))]);
  const client = readFileSync(new URL('../staff/command-app.js', import.meta.url), 'utf8');
  assert.match(client, /action=grok-usage/);
  assert.equal(client.includes('style="'), false);

  const listeners = {};
  const panel = { innerHTML: '' };
  const fresh = { textContent: '' };
  let hash = '#grok';
  const document = {
    hidden: false,
    activeElement: null,
    body: { dataset: { seat: 'byron', finance: '1', admin: '1', name: 'Byron Hill' } },
    querySelector(sel) {
      if (sel === '#panel') return panel;
      if (sel === '#fresh') return fresh;
      if (sel === '#seat-badge') return { textContent: '' };
      return null;
    },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
  };
  const urls = [];
  const context = {
    document,
    location: { get hash() { return hash; }, set hash(value) { hash = value; } },
    history: { replaceState(_state, _title, next) { if (String(next).startsWith('#')) hash = String(next); } },
    console,
    fetch: async (url) => {
      urls.push(String(url));
      const payload = String(url).includes('action=grok-usage')
        ? loadGrokUsage()
        : { ok: true, seat: 'byron', displayName: 'Byron Hill', canViewFinance: true, overview: { kpis: {}, standing_rules: [], highlights: [] }, pipeline: { cases: [] }, roster: { agents: [] }, tasks: { cards: [] }, lenders: {}, files: {}, thread: [] };
      return { ok: true, status: 200, json: async () => payload };
    },
    setInterval() { return 7; },
    clearInterval() {},
    setTimeout,
    clearTimeout,
    Date,
    Map,
    Intl,
    URL,
    Promise,
  };
  context.window = { document, location: context.location, addEventListener(type, fn) { (listeners[type] ||= []).push(fn); } };
  vm.createContext(context);
  vm.runInContext(client, context);
  for (let i = 0; i < 20 && !panel.innerHTML.includes('<h2>Grok Bot usage</h2>'); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const html = panel.innerHTML;
  assert.match(html, /<h2>Grok Bot usage<\/h2>/);
  assert.match(html, /Last updated 29 Nov 2026 11:59 Paris/);
  assert.equal(fresh.textContent, 'Last updated 29 Nov 2026 11:59 Paris');
  assert.match(html, />Ultra</);
  assert.match(html, /93\.8% used/);
  assert.match(html, /width="93\.8"/);
  assert.match(html, /Remaining <strong>6\.2%<\/strong>/);
  assert.match(html, /Resets Friday 4 December 2026 at 10:48 Paris time/);
  assert.match(html, /id="grok-countdown"/);
  assert.match(html, /data-resets-at="2026-12-04T10:48:00\+01:00"/);
  assert.match(html, /\d+ days?, \d+ hours?, \d+ minutes?, \d+ seconds?/);
  assert.match(html, /Off \(managed by team admin\)/);
  assert.match(html, /7-day share trend/);
  assert.match(html, /Wed 25 Nov 16%/);
  assert.match(html, />16%</);
  assert.match(html, />38%</);
  assert.match(html, />28%</);
  assert.match(html, />14%</);
  assert.match(html, />4%</);
  assert.match(html, />so far</);
  assert.equal(html.includes('style='), false);
  assert.equal(urls.filter((url) => url.includes('action=grok-usage')).length, 1);
});
