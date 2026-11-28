import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  composeAvm,
  floorAreaFlag,
  indicativeFromComps,
  portalLinks,
  rankComparables,
  subjectFloorArea,
  valuationSaleParams,
} from '../lib/property-comps.js';
import {
  BORROWER_TITLE,
  WARNING_LINE,
  buildLorModel,
  checkLorText,
  diffSnapshots,
  lorStoragePath,
  renderLorPdf,
} from '../lib/lor-report.js';
import { addressReady, propertyExtras, schedulePropertyEnrichment } from '../lib/property-enrichment-schedule.js';
import { drainPropertyEnrichment, releaseLorVersion } from '../lib/property-enrichment-job.js';
import worker from '../api/property-enrichment-worker.js';

const subject = {
  address: '14 Marston Road, Oxford',
  postcode: 'OX3 0JA',
  residential_type: 'House',
  bedrooms: 3,
  bathrooms: 1,
  floor_area_sqft: 1000,
};

function sale(over) {
  return {
    address: '12 Marston Road, Oxford, OX3 0JA',
    street: 'MARSTON ROAD',
    postcode: 'OX3 0JA',
    sold_price: 500000,
    sold_date: '2024-06-01',
    property_type: 'semi-detached',
    tenure: 'Freehold',
    new_build: false,
    floor_area_sqft: 980,
    habitable_rooms: 5,
    same_postcode: true,
    distance_miles: 0,
    distance_basis: 'same postcode',
    ...over,
  };
}

test('borrower square footage wins and EPC floor area carries the outdated flag', () => {
  assert.deepEqual(subjectFloorArea({ square_footage: '1200', floor_area_unit_entered: 'sqft', epc_floor_area_m2: '90' }).floor_area_source, 'borrower');
  const epc = subjectFloorArea({ epc_floor_area_m2: '90', epc_registration_date: '2014-03-02' });
  assert.equal(epc.floor_area_source, 'epc');
  assert.equal(epc.floor_area_sqft, 969);
  assert.equal(epc.floor_area_flag, floorAreaFlag('2014-03-02'));
  assert.match(epc.floor_area_flag, /EPC floor area, may be outdated \(lodged 2014-03-02\)/);
  assert.equal(subjectFloorArea({}).floor_area_sqft, null);
});

test('comparables stay on type and floor area, then the indicative figure is the median rate', () => {
  const comps = rankComparables([
    sale({}),
    sale({ address: '2 Other Street, Oxford, OX3 0JA', street: 'OTHER STREET', property_type: 'flat-maisonette', sold_price: 250000, floor_area_sqft: 600 }),
    sale({ address: '20 Marston Road, Oxford, OX3 0JA', sold_price: 900000, floor_area_sqft: 1800 }),
    sale({ address: '16 Marston Road, Oxford, OX3 0JA', sold_price: 450000, floor_area_sqft: 900, epc_certificate: '1111' }),
  ], subject);
  assert.equal(comps.length, 2);
  assert.equal(comps.every((comp) => comp.property_type !== 'flat-maisonette'), true);
  assert.equal(comps[0].source.includes('EPC') || comps[1].source.includes('HM Land Registry Price Paid'), true);
  const figure = indicativeFromComps(comps, 1000);
  assert.equal(figure.label, 'indicative, not an AVM');
  assert.equal(figure.method, 'median adjusted price per sq ft x subject sq ft');
  assert.equal(figure.estimate, Math.round(figure.price_per_sqft * 1000));
  const links = portalLinks({ postcode: 'OX3 0JA', street: 'Marston Road', town: 'Oxford' });
  assert.match(links.zoopla_sold_search, /zoopla\.co\.uk/);
  assert.match(links.rightmove_sold_search, /rightmove\.co\.uk/);
  assert.match(links.note, /licensed feed/);
});

test('PropertyData is wired and an absent or refused AVM stays indicative', () => {
  const params = valuationSaleParams({ ...subject, construction_age_band: '2003-2006', built_form: 'Semi-Detached', garden: 'Yes', parking: 'No' });
  assert.equal(params.params.property_type, 'semi-detached_house');
  assert.ok(params.missing.includes('finish_quality'));
  const indicative = { label: 'indicative, not an AVM', estimate: 480000, price_per_sqft: 480, subject_sqft: 1000, sample: 4 };
  const missing = composeAvm({ status: 'not_configured', missing_inputs: [] }, indicative);
  assert.equal(missing.kind, 'indicative');
  assert.equal(missing.label, 'indicative, not an AVM');
  assert.match(missing.gap, /No AVM provider key/);
  const failed = composeAvm({ status: 'error', provider: 'propertydata', endpoint: 'valuation-sale', missing_inputs: ['finish_quality'], provider_message: 'finish_quality required' }, indicative);
  assert.equal(failed.kind, 'indicative');
  assert.match(failed.gap, /finish quality/);
});

test('the report is versioned, compliant, and does not use the internal name', () => {
  const base = {
    address: '14 Marston Road', postcode: 'OX3 0JA', bedrooms: 3, floor_area_sqft: 1000,
    floor_area_source: 'epc', floor_area_flag: floorAreaFlag('2014-03-02'),
    loan_amount: 250000, purpose: 'Refinance / repay existing lender', form_stage: 'partial', form_step: 3,
    avm_kind: 'indicative', avm_label: 'indicative, not an AVM', indicative_estimate: 480000,
    indicative_price_per_sqft: 480, indicative_subject_sqft: 1000, indicative_sample: 4,
    comp_count: 1, comps: [{ address: '12 Marston Road, Oxford', description: 'semi-detached freehold, sold 1 Jun 2024 for £500,000', source: 'HM Land Registry Price Paid; EPC' }],
    portal_note: 'Zoopla and Rightmove are stored as search links only.',
    zoopla_sold_search: 'https://www.zoopla.co.uk/house-prices/ox3-0ja/',
    rightmove_sold_search: 'https://www.rightmove.co.uk/house-prices/ox3-0ja.html',
  };
  const first = buildLorModel({ snapshot: base, versionNo: 1, diff: diffSnapshots(null, base), reference: 'ENRICH-CHECK-1', createdAt: '2026-11-28T12:00:00.000Z' });
  assert.equal(first.title, BORROWER_TITLE);
  assert.equal(first.compliance.ok, true, first.compliance.failures.join(','));
  assert.equal(checkLorText(first.text).ok, true);
  assert.doesNotMatch(first.text, /Loan Offer Report|FCA authorised|interest rate/i);
  assert.match(first.text, new RegExp(WARNING_LINE));
  assert.match(first.text, /EPC floor area, may be outdated \(lodged 2014-03-02\)/);
  const pdf = renderLorPdf(first);
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  const raw = pdf.toString('latin1');
  assert.match(raw, /YOUR HOME MAY BE REPOSSESSED/);
  assert.doesNotMatch(raw, /Loan Offer Report/);
  const second = { ...base, loan_amount: 300000, form_stage: 'submitted' };
  const diff = diffSnapshots(base, second);
  assert.deepEqual(diff.map((row) => row.field).sort(), ['form_stage', 'loan_amount']);
  const again = buildLorModel({ snapshot: second, versionNo: 2, diff, reference: 'ENRICH-CHECK-1', createdAt: '2026-11-28T13:00:00.000Z' });
  assert.equal(again.compliance.ok, true, again.compliance.failures.join(','));
  assert.match(first.text, /Version 1/);
  assert.match(again.text, /Version 2/);
  assert.match(again.text, /loan_amount/);
  assert.doesNotMatch(again.text, /Version 1/);
});

test('each report snapshot gets its own file, even at the same version number', () => {
  const first = lorStoragePath('lead-1', 2, 'aaaaaaaaaaaaaaaa');
  const second = lorStoragePath('lead-1', 2, 'bbbbbbbbbbbbbbbb');
  assert.equal(first, 'lead-1/v2-aaaaaaaaaaaaaaaa.pdf');
  assert.notEqual(first, second);
});

test('borrower surfaces do not receive the report, and release names only Byron, Chris or Lizzie', async () => {
  assert.equal(addressReady({ security_postcode: 'OX3 0JA', security_address: '14 Marston Road' }), true);
  assert.equal(addressReady({ security_postcode: 'OX3 0JA', security_address: '' }), false);
  assert.deepEqual(propertyExtras({ bathrooms: 2, square_footage: '1100', loan_amount: 1 }), { bathrooms: 2, square_footage: '1100' });
  schedulePropertyEnrichment({ answers: { security_postcode: 'OX3 0JA', security_address: '14 Marston Road' }, env: {} });
  const refused = await releaseLorVersion({ callWith: 'Pat' });
  assert.equal(refused.error, 'call_with');
  const form = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  const screen = form.slice(form.indexOf('Your Lending Options Report has been prepared'), form.indexOf('Your Lending Options Report has been prepared') + 500);
  assert.match(screen, /Book your call/);
  assert.match(screen, /CAL/);
  assert.match(form, /const CAL = "https:\/\/calendly\.com\/byron-hill\/posfin-bridging-finance-consultation-30-min-byron"/);
  assert.doesNotMatch(screen, /renderScorecard|routeCard|pdf|avm|£/);
  assert.doesNotMatch(form, /Loan Offer Report/);
  const api = readFileSync(new URL('../api/factfind.js', import.meta.url), 'utf8');
  assert.match(api, /schedulePropertyEnrichment/);
  assert.doesNotMatch(api, /lor_versions|signedURL|avm_estimate/);
  let status = 0;
  const res = { setHeader() {}, end() { status = this.statusCode; } };
  await worker({ method: 'POST', headers: {} }, res);
  assert.equal(status, 401);
});

test('the queue claim is one database call, not a filter the worker can miss', async () => {
  const calls = [];
  const fetcher = async (url, options = {}) => {
    calls.push({ url, body: options.body || '' });
    if (String(url).includes('claim_property_enrichment')) {
      return { ok: true, text: async () => '[]' };
    }
    return { ok: false, text: async () => '' };
  };
  const drained = await drainPropertyEnrichment({
    env: { FF_SUPABASE_URL: 'https://example.supabase.co', FF_ALERT_SERVICE_KEY: 'service-key' },
    fetcher,
    limit: 1,
  });
  assert.equal(drained.ok, true);
  assert.equal(drained.ran, 0);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/rpc\/claim_property_enrichment$/);
  assert.match(calls[0].body, /"p_limit":1/);
});
