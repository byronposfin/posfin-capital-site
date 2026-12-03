import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/factfind.js';
import { landFields } from '../lib/ff-land-fields.js';
import { visible } from '../lib/ff-land.js';
import {
  STAGE_FORM_SUBMITTED, STAGE_NEW_ENQUIRY, PIPELINE_ID,
  acquisitionLead, classifyLead, contactCustomFields, drainHighlevel, factfindLead,
  intakeLead, intakeSyncDecision, isTestLead, queueHighlevelLead, resetHighlevelCache,
  sourceText, syncHighlevelLead, tagsFor, tidyHighlevel, toE164,
} from '../lib/highlevel-leads.js';

const TOKEN = 'pit-test-token-value';
const LOCATION = 'kRwDYMMKpMX6Tm1hHqG6';
const ENV = {
  HIGHLEVEL_PRIVATE_TOKEN: TOKEN,
  HIGHLEVEL_LOCATION_ID: LOCATION,
};

function jsonResponse(status, data, retryAfter) {
  return {
    ok: status < 300,
    status,
    headers: { get: (name) => (name === 'retry-after' ? retryAfter : null) },
    text: async () => JSON.stringify(data),
    json: async () => data,
  };
}

function mockHighlevel(decide) {
  const calls = [];
  const fetcher = async (url, opts = {}) => {
    const parsed = new URL(url);
    const call = {
      method: opts.method || 'GET',
      path: parsed.pathname,
      search: parsed.search,
      body: opts.body ? JSON.parse(opts.body) : null,
      headers: opts.headers || {},
    };
    calls.push(call);
    const route = decide(call) || { status: 200, data: {} };
    return jsonResponse(route.status || 200, route.data === undefined ? {} : route.data, route.retryAfter);
  };
  return { calls, fetcher };
}

function fieldsReady(call) {
  if (call.path.includes('/customFields')) {
    if (call.method === 'GET') return { data: { customFields: [{ fieldKey: 'contact.lead_reference', id: 'field-1' }] } };
    return { data: { customField: { id: 'field-1', fieldKey: 'contact.lead_reference' } } };
  }
  return null;
}

function happy(extra = {}) {
  return (call) => {
    const ready = fieldsReady(call);
    if (ready) return ready;
    if (call.path === '/contacts/search/duplicate') return { data: { contact: null } };
    if (call.path === '/contacts/search') return { data: { contacts: [] } };
    if (call.path === '/contacts/upsert' || call.path === '/contacts/') {
      return { data: { new: true, contact: { id: 'contact-1', tags: [] } } };
    }
    if (call.path.endsWith('/tags')) return { data: { tags: call.body.tags } };
    if (call.path === '/opportunities/search') return { data: { opportunities: extra.opportunities || [] } };
    if (call.path.startsWith('/opportunities')) return { data: { new: true, opportunity: { id: 'opp-1' } } };
    return null;
  };
}

const fact = factfindLead({
  reference: 'POSFIN-WEB-AB23CD',
  answers: {
    full_name: 'Ada Lovelace',
    email: 'Ada@Example.com',
    phone: '07700 900 111',
    security_address: '1 Security Street',
    security_postcode: 'sw1a1aa',
    home_postcode: 'E1 6AN',
    company_name: 'Analytical Engines',
    property_value: '£750,000',
    loan_amount: 250000,
    purpose: 'Auction purchase',
    purpose_headline: 'Complete before exchange',
    notes: 'Call after 6',
  },
  attribution: { utm_source: 'google', utm_campaign: 'bridge-june', utm_content: 'ad-group-1' },
});

test('test leads are skipped unless the acceptance flag is set on a test', () => {
  assert.equal(isTestLead({ fullName: 'LAND API TEST', reference: 'POSFIN-WEB-AB23CD' }), true);
  assert.equal(isTestLead({ reference: 'TEST-NIGHT-1202', fullName: 'Night Check' }), true);
  assert.equal(isTestLead({ is_test: true, fullName: 'Ada Lovelace', reference: 'POSFIN-WEB-AB23CD' }), true);
  assert.equal(isTestLead({ testMode: true, fullName: 'Ada Lovelace', reference: 'POSFIN-WEB-AB23CD' }), true);
  assert.equal(isTestLead({ fullName: 'Contest Winner', reference: 'POSFIN-WEB-AB23CD' }), false);
  assert.equal(classifyLead({ ...fact, fullName: 'TEST LEAD', notes: '' }).reason, 'test');
  assert.equal(classifyLead({ ...fact, isTest: true }).reason, 'test');
  assert.equal(classifyLead({ ...fact, synthetic: true }).reason, 'verify');
  const allowed = classifyLead({ ...fact, fullName: 'TEST LEAD', notes: '', acceptance: true, isTest: true });
  assert.equal(allowed.action, 'sync');
  assert.equal(allowed.acceptance, true);
  const realWithFlag = classifyLead({ ...fact, acceptance: true });
  assert.equal(realWithFlag.acceptance, false);
});

test('phone is normalised and searched before email', async () => {
  resetHighlevelCache();
  assert.equal(toE164('07700 900 111'), '+447700900111');
  let emailLookups = 0;
  const { calls, fetcher } = mockHighlevel((call) => {
    const ready = fieldsReady(call);
    if (ready) return ready;
    if (call.path === '/contacts/search/duplicate' && call.search.includes('number=')) {
      return { data: { contact: { id: 'contact-9', phone: '+447700900111', email: 'kept@example.com', tags: ['existing'] } } };
    }
    if (call.search.includes('email=') || (call.body && call.body.filters && call.body.filters[0].field === 'email')) emailLookups++;
    return happy()(call);
  });
  const result = await syncHighlevelLead(fact, ENV, fetcher);
  assert.equal(result.ok, true);
  assert.equal(result.contactId, 'contact-9');
  assert.equal(result.created, false);
  assert.equal(emailLookups, 0);
  const firstLookup = calls.find((call) => call.path === '/contacts/search/duplicate');
  assert.match(firstLookup.search, /number=%2B447700900111/);
  const update = calls.find((call) => call.method === 'PUT');
  assert.equal(update.path, '/contacts/contact-9');
  assert.equal(update.body.email, undefined);
  assert.equal(update.body.tags, undefined);
  assert.equal(calls.some((call) => call.path === '/contacts/upsert'), false);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test('email is used only after the phone lookup misses', async () => {
  resetHighlevelCache();
  const { calls, fetcher } = mockHighlevel((call) => {
    const ready = fieldsReady(call);
    if (ready) return ready;
    if (call.path === '/contacts/search/duplicate' && call.search.includes('email=')) {
      return { data: { contact: { id: 'contact-3', email: 'ada@example.com', tags: [] } } };
    }
    return happy()(call);
  });
  const result = await syncHighlevelLead(fact, ENV, fetcher);
  assert.equal(result.contactId, 'contact-3');
  const paths = calls.map((call) => call.path + call.search);
  const phoneAt = paths.findIndex((path) => path.includes('number='));
  const emailAt = paths.findIndex((path) => path.includes('email='));
  assert.ok(phoneAt >= 0 && phoneAt < emailAt);
  assert.equal(calls.some((call) => call.path === '/contacts/upsert'), false);
  assert.equal(calls.find((call) => call.method === 'PUT').path, '/contacts/contact-3');
});

test('a fact find maps onto Form Submitted with the brief fields', async () => {
  resetHighlevelCache();
  const { calls, fetcher } = mockHighlevel(happy());
  const result = await syncHighlevelLead(fact, ENV, fetcher);
  assert.equal(result.stageId, STAGE_FORM_SUBMITTED);
  const upsert = calls.find((call) => call.path === '/contacts/upsert');
  assert.equal(upsert.headers.Version, '2021-07-28');
  assert.equal(upsert.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(upsert.body.locationId, LOCATION);
  assert.equal(upsert.body.firstName, 'Ada');
  assert.equal(upsert.body.lastName, 'Lovelace');
  assert.equal(upsert.body.email, 'ada@example.com');
  assert.equal(upsert.body.phone, '+447700900111');
  assert.equal(upsert.body.address1, '1 Security Street');
  assert.equal(upsert.body.postalCode, 'SW1A 1AA');
  assert.equal(upsert.body.companyName, 'Analytical Engines');
  assert.equal(upsert.body.source, 'Posfin website fact find POSFIN-WEB-AB23CD');
  assert.equal(upsert.body.tags, undefined);
  const keys = Object.fromEntries(upsert.body.customFields.map((field) => [field.key, field.fieldValue]));
  assert.equal(keys['contact.lead_reference'], 'POSFIN-WEB-AB23CD');
  assert.equal(keys['contact.postcode'], 'SW1A 1AA');
  assert.equal(keys['contact.security_address_postcode'], 'SW1A 1AA');
  assert.equal(keys['contact.home_address_postcode'], 'E1 6AN');
  assert.equal(keys['contact.market_value_of_security_property'], 750000);
  assert.equal(keys['contact.amount_you_would_like_to_borrow'], 250000);
  assert.match(keys['contact.purpose'], /Auction purchase/);
  assert.match(keys['contact.what_is_the_purpose_of_the_bridging_loan'], /Complete before exchange/);
  assert.equal(keys['contact.utm_source'], 'google');
  assert.equal(keys['contact.campaign_name'], 'bridge-june');
  assert.equal(keys['contact.adgroup'], 'ad-group-1');
  const tags = calls.find((call) => call.path.endsWith('/tags')).body.tags;
  assert.deepEqual(tags, ['source:web-factfind', 'website form completed']);
  const opportunity = calls.find((call) => call.path === '/opportunities/');
  assert.equal(opportunity.body.name, 'POSFIN-WEB-AB23CD');
  assert.equal(opportunity.body.pipelineId, PIPELINE_ID);
  assert.equal(opportunity.body.pipelineStageId, STAGE_FORM_SUBMITTED);
  assert.equal(opportunity.body.status, 'open');
  assert.equal(opportunity.body.monetaryValue, 250000);
  assert.equal(opportunity.body.customFields[0].key, 'opportunity.loan_requested');
  assert.equal(opportunity.body.customFields[0].fieldValue, 250000);
});

test('main-loan, product, contact and acquisition enquiries use New Enquiry', () => {
  const main = intakeLead({
    product: 'main_loan',
    data: {
      first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com', mobile: '07700900222',
      deal_ref: 'POSFIN-ML-1234', loan_amount: '180000', property_value: '400000', postcode: 'M1 1AE',
      property_address: '2 Loan Lane', loan_purpose: 'Refinance', page_source: 'main-loan',
    },
  });
  assert.equal(main.stage, 'new_enquiry');
  assert.deepEqual(tagsFor(main), ['source:web-main-loan']);
  assert.equal(sourceText(main), 'Posfin website main-loan POSFIN-ML-1234');
  const product = intakeLead({
    product: 'purchase_refurb',
    data: { first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com', mobile: '07700900222', deal_ref: 'POSFIN-PR-1234', page_source: 'purchase-refurb' },
  });
  assert.deepEqual(tagsFor(product), ['source:web-product', 'source:web-purchase-refurb']);
  const contact = intakeLead({
    product: 'main_loan',
    data: { first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com', mobile: '07700900222', deal_ref: 'POSFIN-T1-1234', page_source: 'tier-1-get-your-options' },
  });
  assert.ok(tagsFor(contact).includes('source:web-main-loan'));
  assert.ok(tagsFor(contact).includes('source:web-enquiry'));
  const acquisition = acquisitionLead({ name: 'Grace Hopper', email: 'grace@example.com', phone: '07700900222', company: 'Hopper Ltd', type: 'Trading business', ticket: '£2,000,000' }, 'POSFIN-ACQ-1234', false);
  assert.equal(acquisition.stage, 'new_enquiry');
  assert.deepEqual(tagsFor(acquisition), ['source:web-enquiry']);
  assert.equal(sourceText(acquisition), 'Posfin website enquiry POSFIN-ACQ-1234');
  assert.equal(contactCustomFields(acquisition).find((field) => field.key === 'contact.amount_you_would_like_to_borrow').fieldValue, 2000000);
  assert.equal(intakeSyncDecision({ partial: true, firstCompletion: false }, { product: 'main_loan', data: { deal_ref: 'POSFIN-ML-1234' } }).reason, 'not_complete');
  assert.equal(intakeSyncDecision({ firstCompletion: true }, { synthetic: true, product: 'main_loan', data: main }).reason, 'verify');
  assert.equal(intakeSyncDecision({ declined: true, firstCompletion: true }, { product: 'main_loan', data: main }).reason, 'not_complete');
});

test('an open opportunity is not moved backwards, and New Enquiry can move to Form Submitted', async () => {
  resetHighlevelCache();
  const later = '11111111-2222-4333-8444-555555555555';
  const held = mockHighlevel(happy({
    opportunities: [{ id: 'opp-live', pipelineId: PIPELINE_ID, pipelineStageId: later, status: 'open' }],
  }));
  await syncHighlevelLead(fact, ENV, held.fetcher);
  const heldBody = held.calls.find((call) => call.path === '/opportunities/upsert').body;
  assert.equal(heldBody.id, 'opp-live');
  assert.equal(heldBody.pipelineStageId, undefined);

  resetHighlevelCache();
  const forward = mockHighlevel(happy({
    opportunities: [{ id: 'opp-new', pipelineId: PIPELINE_ID, pipelineStageId: STAGE_NEW_ENQUIRY, status: 'open' }],
  }));
  await syncHighlevelLead(fact, ENV, forward.fetcher);
  assert.equal(forward.calls.find((call) => call.path === '/opportunities/upsert').body.pipelineStageId, STAGE_FORM_SUBMITTED);

  resetHighlevelCache();
  const enquiry = intakeLead({
    product: 'main_loan',
    data: { first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com', mobile: '07700900222', deal_ref: 'POSFIN-ML-1234' },
  });
  const backward = mockHighlevel(happy({
    opportunities: [{ id: 'opp-form', pipelineId: PIPELINE_ID, pipelineStageId: STAGE_FORM_SUBMITTED, status: 'open' }],
  }));
  await syncHighlevelLead(enquiry, ENV, backward.fetcher);
  assert.equal(backward.calls.find((call) => call.path === '/opportunities/upsert').body.pipelineStageId, undefined);
});

test('acceptance creates a tagged test contact and will not update or delete a real one', async () => {
  resetHighlevelCache();
  const testLead = { ...fact, fullName: 'TEST LEAD', notes: '', isTest: true, acceptance: true, reference: 'TEST-WEB-AB23CD' };
  const blocked = mockHighlevel((call) => {
    const ready = fieldsReady(call);
    if (ready) return ready;
    if (call.path === '/contacts/search/duplicate' && call.search.includes('number=')) {
      return { data: { contact: { id: 'real-1', phone: '+447700900111', firstName: 'Ada', tags: ['customer'] } } };
    }
    return happy()(call);
  });
  const refused = await syncHighlevelLead(testLead, ENV, blocked.fetcher);
  assert.equal(refused.error, 'acceptance_existing_contact');
  assert.equal(blocked.calls.some((call) => call.method === 'PUT' || call.path === '/contacts/'), false);

  resetHighlevelCache();
  const created = mockHighlevel(happy());
  const made = await syncHighlevelLead(testLead, ENV, created.fetcher);
  assert.equal(made.ok, true);
  assert.equal(made.acceptance, true);
  const create = created.calls.find((call) => call.path === '/contacts/');
  assert.ok(create.body.tags.includes('acceptance-test'));
  assert.ok(create.body.tags.includes('source:web-factfind'));
  assert.equal(created.calls.some((call) => call.path === '/contacts/upsert'), false);

  const tidyCalls = [];
  const tidyFetcher = async (url, opts = {}) => {
    const path = new URL(url).pathname;
    tidyCalls.push({ method: opts.method || 'GET', path });
    if (path === '/contacts/contact-1' && (opts.method || 'GET') === 'GET') {
      return jsonResponse(200, { contact: { id: 'contact-1', firstName: 'TEST', lastName: 'LEAD', source: 'Posfin website fact find TEST-WEB-AB23CD', tags: ['acceptance-test', 'source:web-factfind'] } });
    }
    return jsonResponse(200, {});
  };
  const tidied = await tidyHighlevel({ ...testLead, contactId: 'contact-1', opportunityId: 'opp-1', acceptance: true }, ENV, tidyFetcher);
  assert.equal(tidied.ok, true);
  assert.deepEqual(tidyCalls.map((call) => `${call.method} ${call.path}`), [
    'GET /contacts/contact-1',
    'DELETE /opportunities/opp-1',
    'DELETE /contacts/contact-1',
  ]);
  const unsafe = await tidyHighlevel({ ...fact, contactId: 'real-1', opportunityId: 'opp-live', acceptance: true, fullName: 'Ada Lovelace' }, ENV, async () => {
    throw new Error('must not fetch');
  });
  assert.equal(unsafe.error, 'not_acceptance');
});

test('a missing lead_reference field is created, and a HighLevel error stays retryable', async () => {
  resetHighlevelCache();
  const { calls, fetcher } = mockHighlevel((call) => {
    if (call.path.includes('/customFields') && call.method === 'GET') return { data: { customFields: [] } };
    if (call.path.includes('/customFields') && call.method === 'POST') {
      assert.equal(call.body.name, 'Lead Reference');
      assert.equal(call.body.dataType, 'TEXT');
      assert.equal(call.body.model, 'contact');
      return { data: { customField: { fieldKey: 'contact.lead_reference' } } };
    }
    return happy()(call);
  });
  const created = await syncHighlevelLead(fact, ENV, fetcher);
  assert.equal(created.ok, true);
  assert.equal(calls.filter((call) => call.path.includes('/customFields') && call.method === 'POST').length, 1);

  resetHighlevelCache();
  const failing = mockHighlevel((call) => {
    const ready = fieldsReady(call);
    if (ready) return ready;
    if (call.path === '/contacts/search/duplicate' || call.path === '/contacts/search') return { data: { contact: null, contacts: [] } };
    if (call.path === '/contacts/upsert') return { status: 500, data: { message: 'upstream' } };
    return happy()(call);
  });
  const failed = await syncHighlevelLead(fact, ENV, failing.fetcher);
  assert.equal(failed.ok, false);
  assert.equal(failed.retry, true);
  assert.equal(failed.status, 500);
  assert.equal(JSON.stringify(failed).includes('Ada'), false);
});

test('without a token nothing calls HighLevel, and the outbox claim retries a failure', async () => {
  const unconfigured = await queueHighlevelLead(fact, {}, async () => { throw new Error('must not fetch'); });
  assert.equal(unconfigured.status, 'inline');
  assert.equal((await unconfigured.pending).status, 'not_configured');
  const named = await queueHighlevelLead({ ...fact, fullName: 'TEST LEAD', notes: '' }, ENV, async () => { throw new Error('must not fetch'); });
  assert.equal(named.status, 'skipped');

  const row = {
    id: 'row-1', source: 'web-factfind', reference: 'POSFIN-WEB-AB23CD', lease_id: 'lease-1', attempts: 1,
    payload: fact, created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(), contact_id: null, opportunity_id: null, job: 'pending',
  };
  let finished;
  const drained = await drainHighlevel({
    ...ENV,
    FF_SUPABASE_URL: 'https://vgflcrfaudrvrdmxjdtl.supabase.co',
    FF_ALERT_SERVICE_KEY: 'service-key-1234567890',
  }, async (url, opts = {}) => {
    if (String(url).endsWith('/highlevel_lead_claim')) return jsonResponse(200, [row]);
    if (String(url).endsWith('/highlevel_lead_finish')) {
      finished = JSON.parse(opts.body);
      return jsonResponse(200, true);
    }
    if (String(url).includes('/customFields')) return jsonResponse(200, { customFields: [{ fieldKey: 'contact.lead_reference' }] });
    if (String(url).includes('/contacts/upsert')) return jsonResponse(500, { message: 'upstream' });
    return jsonResponse(200, { contact: null, contacts: [] });
  });
  assert.equal(drained.ok, false);
  assert.equal(drained.overdue, true);
  assert.equal(finished.p_result, 'unknown');
  assert.equal(finished.p_lease_id, 'lease-1');
  assert.equal(JSON.stringify(finished).includes(TOKEN), false);

  const missing = await drainHighlevel({
    ...ENV,
    FF_SUPABASE_URL: 'https://vgflcrfaudrvrdmxjdtl.supabase.co',
    FF_ALERT_SERVICE_KEY: 'service-key-1234567890',
  }, async () => jsonResponse(404, { code: 'PGRST202', message: 'highlevel_lead_claim not found' }));
  assert.equal(missing.skipped, true);
  assert.equal(missing.reason, 'outbox_missing');
});

test('the fact find response stays 200 when HighLevel throws, and a test name does not call it', async () => {
  const previous = { ...process.env };
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const target = String(url);
    calls.push(target);
    if (target.includes('leadconnectorhq.com')) throw new Error('highlevel down');
    const body = opts.body ? JSON.parse(opts.body) : {};
    return jsonResponse(200, target.endsWith('rate_hit') ? true : [{
      reference: 'POSFIN-WEB-ADA234', status: target.endsWith('submit') ? 'submitted' : 'draft', step: 5, updated_at: '2026-12-03', submitted_at: '2026-12-03',
    }], null, body);
  };
  Object.assign(process.env, {
    FF_BACKEND: 'leads', FF_SUPABASE_URL: 'http://127.0.0.1:9999', FF_SUPABASE_KEY: 'mock', FF_HASH_SALT: 'mock',
    HIGHLEVEL_PRIVATE_TOKEN: TOKEN, HIGHLEVEL_LOCATION_ID: LOCATION, HIGHLEVEL_ALLOW_LOCAL: 'true',
  });
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  delete process.env.FF_ALERT_DURABLE;
  delete process.env.LEAD_ALERT_EMAIL;
  const answers = landAnswers();
  const run = async (name) => {
    calls.length = 0;
    let out = '';
    const res = { setHeader() {}, end(payload) { out = payload; } };
    await handler({ method: 'POST', headers: {}, body: { action: 'submit', code: 'ABCD-EFGH-JKLM', answers: { ...answers, full_name: name } } }, res);
    return { status: res.statusCode, body: JSON.parse(out) };
  };
  try {
    const failed = await run('Ada Lovelace');
    assert.equal(failed.status, 200);
    assert.equal(failed.body.ok, true);
    assert.equal(failed.body.reference, 'POSFIN-WEB-ADA234');
    assert.equal(failed.body.highlevel, undefined);
    assert.equal(JSON.stringify(failed.body).includes(TOKEN), false);
    assert.ok(calls.some((url) => url.includes('leadconnectorhq.com')));
    const quiet = await run('LAND API TEST');
    assert.equal(quiet.status, 200);
    assert.equal(calls.some((url) => url.includes('leadconnectorhq.com')), false);
  } finally {
    global.fetch = original;
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});

test('the sql queue does not backfill old leads and the other forms hook the right paths', () => {
  const sql = readFileSync(new URL('../sql/20261203_highlevel_lead_outbox.sql', import.meta.url), 'utf8');
  assert.match(sql, /coalesce\(new\.is_test, false\)/);
  assert.match(sql, /TEST/);
  assert.doesNotMatch(sql, /from pipeline\.web_leads/i);
  assert.match(sql, /no historical backfill/i);
  const lead = readFileSync(new URL('../api/lead.js', import.meta.url), 'utf8');
  const gate = lead.indexOf('!saved.firstCompletion');
  const hook = lead.lastIndexOf('intakeSyncDecision');
  assert.ok(gate > 0 && hook > gate);
  const acquisition = readFileSync(new URL('../api/acquisition-lead.js', import.meta.url), 'utf8');
  assert.match(acquisition, /acquisitionLead/);
  const introducer = readFileSync(new URL('../api/introducer.js', import.meta.url), 'utf8');
  assert.doesNotMatch(introducer, /highlevel-leads/);
  const worker = readFileSync(new URL('../api/factfind-alert-worker.js', import.meta.url), 'utf8');
  assert.match(worker, /drainHighlevel/);
});

function landAnswers() {
  const answers = { asset_type: 'Land' };
  for (let pass = 0; pass < 3; pass++) {
    for (const field of landFields) {
      if (!visible(field, answers) || answers[field.key] !== undefined) continue;
      answers[field.key] = field.type === 'bool'
        ? true
        : field.type === 'date'
          ? '1980-04-02'
          : field.options
            ? (field.options.includes('No') ? 'No' : field.options.includes('None') ? 'None' : field.options[0])
            : field.type === 'number'
              ? 100000
              : 'Synthetic';
    }
  }
  return {
    ...answers,
    full_name: 'Ada Lovelace',
    email: 'ada@example.invalid',
    phone: '07700900000',
    property_value: 200000,
    loan_amount: 100000,
    term_months: '6',
    secured_lending: 'No, it’s unencumbered',
  };
}
