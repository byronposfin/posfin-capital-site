import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, O, SECOND_CHARGE_LENDER_OPTIONS } from '../lib/ff-schema.js';

const BANKS = [
  'Barclays', 'HSBC UK', 'Lloyds Bank', 'Halifax', 'NatWest', 'Royal Bank of Scotland',
  'Santander UK', 'Nationwide', 'TSB', 'Metro Bank', 'Virgin Money', 'The Co-operative Bank', 'Other bank',
];

test('second-charge lenders are the bank list, in order, from one constant', () => {
  assert.deepEqual(SECOND_CHARGE_LENDER_OPTIONS, BANKS);
  assert.equal(O.property_second_charge_lender, SECOND_CHARGE_LENDER_OPTIONS);
  const joined = BANKS.join('|');
  assert.doesNotMatch(joined, /HMRC|Borough|LLP|solicitor|law firm/i);
});

test('property charge, tenure and lease years save on their own keys', () => {
  assert.deepEqual(O.property_first_charge_status, [
    'Mortgage expired',
    'Mortgage expiring within 3 months',
    'Mortgage expiring within 6 months',
    'Current mortgage in term',
  ]);
  assert.deepEqual(O.property_tenure, ['Freehold', 'Leasehold']);
  const saved = validate({
    asset_type: 'Residential',
    tenure: 'Freehold',
    property_tenure: 'Leasehold',
    lease_years_remaining: '82',
    property_first_charge_status: 'Mortgage Expired',
    property_second_charge_lender: 'HSBC UK',
    first_charge_status: 'In arrears',
  }, false, false);
  assert.equal(saved.errors.property_tenure, undefined);
  assert.equal(saved.clean.tenure, undefined);
  assert.equal(saved.clean.property_tenure, 'Leasehold');
  assert.equal(saved.clean.lease_years_remaining, 82);
  assert.equal(saved.clean.property_first_charge_status, 'Mortgage expired');
  assert.equal(saved.clean.first_charge_status, 'In arrears');
  assert.equal(saved.clean.property_second_charge_lender, undefined);
  assert.equal(saved.clean.second_charge_lender, 'HSBC UK');
  const again = validate(JSON.parse(JSON.stringify(saved.clean)), false, false);
  assert.equal(again.clean.lease_years_remaining, 82);
  const freehold = validate({ property_tenure: 'Freehold', lease_years_remaining: 80 }, false, false);
  assert.equal(freehold.clean.property_tenure, 'Freehold');
  assert.equal(freehold.clean.lease_years_remaining, undefined);
  assert.equal(freehold.errors.lease_years_remaining, undefined);
  const missing = validate({ property_tenure: 'Leasehold' }, true, false);
  assert.equal(missing.errors.lease_years_remaining, 'Enter the years remaining as a whole number.');
  const bad = validate({ property_tenure: 'Leasehold', lease_years_remaining: '12.5' }, false, false);
  assert.equal(bad.errors.lease_years_remaining, 'Enter the years remaining as a whole number.');
  assert.equal(bad.clean.lease_years_remaining, undefined);
  const rejected = validate({ property_second_charge_lender: 'HMRC', second_charge_lender: 'HMRC charge', property_first_charge_status: 'Something else' }, false, false);
  assert.equal(rejected.clean.property_second_charge_lender, undefined);
  assert.equal(rejected.clean.second_charge_lender, 'HMRC charge');
  assert.equal(rejected.clean.property_first_charge_status, undefined);
  const untouched = validate({ first_charge_expiry_month: '2020-01' }, false, false);
  assert.equal(untouched.clean.property_first_charge_status, undefined);
  assert.equal(untouched.clean.first_charge_expiry_month, undefined);
  assert.equal(untouched.errors.property_first_charge_status, undefined);
  const required = validate({}, true, false);
  assert.equal(required.errors.property_first_charge_status, 'Required');
  assert.equal(required.errors.first_charge_expiry_month, undefined);
});

test('the property step renders the new fields and does not reuse the land tenure control', () => {
  const source = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(source, /\["property_first_charge_status","First charge status \*"/);
  assert.doesNotMatch(source, /property_first_charge_status"\]?\s*=\s*["']Mortgage/);
  assert.doesNotMatch(source, /\["property_second_charge_lender"/);
  assert.match(source, /\["property_tenure","Tenure"/);
  assert.match(source, /\["lease_years_remaining","Years remaining on the lease"/);
  assert.match(source, /leasehold=a\.property_tenure==="Leasehold"/);
  assert.match(source, /e\.key==="Escape"/);
  assert.match(source, /openModal\("frontRunnerIntro"/);
  assert.match(source, /openModal\("frontRunnerSpeed"/);
  assert.match(source, /staffFieldsVisible/);
  assert.doesNotMatch(source, /Loan Offer Report/);
  assert.doesNotMatch(source, /id="tenure"/);
});
