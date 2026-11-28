import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, SECOND_CHARGE_LENDER_OPTIONS } from '../lib/ff-schema.js';
import { projectFrontRunner, startingFigure, adjustedLoan, PLACEHOLDER_PENDING_NHF_FIGURES } from '../lib/ff-frontrunner-pricing.js';
import {
  BUSINESS_USE_CHECKBOX, BUSINESS_USE_INFO, DEFAULT_CONTINGENCY, DEFAULT_LEGAL_ALLOWANCE,
  DISCUSSED_WITH_OPTIONS, ELIGIBILITY_LINE, FRONT_RUNNER_PRODUCT_NAMES, INDICATIVE_LINE, INTRO_POPUP,
  SLIDER_MIN, SOLICITOR_OPTIONS, SPEED_POPUP, TYPICAL_FRONT_RUNNER_AMOUNTS, UNAVAILABLE_LINE,
  clientResultLines, defaultSlider, frontRunnerSectionHtml, illustrate, illustrateFromAnswers,
  introModalHtml, sliderAllows, sliderMax, speedModalHtml, staffFieldsVisible, staticClientCopy,
} from '../lib/ff-front-runner.js';
import { buildLorModel, checkLorText } from '../lib/lor-report.js';

const BANNED = /interest rate|monthly rate|\bapr\b|12\s*%|broker fee|\b90\s+days\b|three months|per month|\bpremium\b|starting figure|projected/i;

test('placeholder pricing matches the worked example', () => {
  assert.equal(PLACEHOLDER_PENDING_NHF_FIGURES, true);
  assert.equal(startingFigure(50000, 45000), 95000);
  const priced = projectFrontRunner(95000);
  assert.equal(priced.projected, 135000);
  assert.equal(priced.premium, 40000);
  assert.equal(adjustedLoan(200000, 40000), 240000);
  assert.equal(projectFrontRunner(190000).projected, 270000);
});

test('slider max keeps the first charge plus the amount at or under 50% LTV', () => {
  assert.equal(sliderMax(400000, 100000), 100000);
  assert.equal(sliderMax(500000, 200000), 50000);
  assert.equal(sliderMax(300000, 80000), 70000);
  assert.equal(sliderMax(200000, 95000), 0);
  assert.equal(sliderMax(401000, 0), 200000);
  assert.equal(sliderMax(null, 0), 0);
  assert.equal(defaultSlider(100000), 50000);
  assert.equal(defaultSlider(26000), 26000);
  for (const amount of TYPICAL_FRONT_RUNNER_AMOUNTS) assert.equal(sliderAllows(amount, 100000), true);
  assert.equal(sliderAllows(SLIDER_MIN - 1000, 100000), false);
  assert.equal(sliderAllows(100500, 100000), false);
});

test('illustration uses the example numbers and only three client figures', () => {
  const picture = illustrate({
    propertyValue: 400000,
    firstCharge: 100000,
    frontRunnerNet: 50000,
    redemptions: 45000,
    netAsk: 200000,
    legalAllowance: DEFAULT_LEGAL_ALLOWANCE,
    contingency: DEFAULT_CONTINGENCY,
  });
  assert.equal(picture.starting, 95000);
  assert.equal(picture.projected, 135000);
  assert.equal(picture.premium, 40000);
  assert.equal(picture.adjusted, 240000);
  assert.equal(picture.gross, 247000);
  assert.equal(picture.netLoan, 200000);
  assert.equal(picture.laterNet, 150000);
  assert.equal(picture.ltv, 37.5);
  assert.equal(picture.maximum, 100000);
  const lines = clientResultLines(picture);
  assert.deepEqual(lines, [
    'Net loan: £200,000',
    'Gross loan: £247,000',
    'Mandatory redemptions total: £45,000',
  ]);
  assert.equal(lines.length, 3);
  assert.doesNotMatch(lines.join('\n'), BANNED);
  assert.doesNotMatch(lines.join('\n'), /Legal allowance|Contingency|broker|Premium/);
});

test('an amount above the maximum is clamped before the gross loan is worked out', () => {
  const picture = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 150000,
    redemptions: 45000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(picture.amount, 100000);
  assert.equal(picture.starting, 145000);
  assert.equal(picture.ltv, 50);
});

test('client copy stays inside the compliance lines', () => {
  const copy = staticClientCopy().join('\n');
  assert.equal(INTRO_POPUP.title, 'You may qualify for a Front Runner product');
  assert.equal(INTRO_POPUP.body, 'Based on your answers, you may qualify for our Front Runner product. Front Runner is available up to 50% loan-to-value (LTV). Subject to status, valuation and lender criteria.');
  assert.equal(INTRO_POPUP.button, 'Continue');
  assert.equal(SPEED_POPUP.title, 'How fast can Front Runner complete?');
  assert.equal(SPEED_POPUP.body, 'Typically 3 to 5 working days when everything is clean and there are no redemption delays. Redemptions are now much faster thanks to instant title downloads and our instant redemption chase. This is a realistic guide, not a guarantee.');
  assert.equal(SPEED_POPUP.button, 'Continue');
  assert.equal(BUSINESS_USE_INFO, 'Front Runner is for business use: the majority of the Front Runner loan must be used for business purposes.');
  assert.equal(BUSINESS_USE_CHECKBOX, 'I confirm that the majority of the Front Runner loan is for business use. This is my own declaration.');
  assert.equal(ELIGIBILITY_LINE, 'You may qualify for up to 50% LTV based on your equity');
  assert.equal(UNAVAILABLE_LINE, 'Over 50% LTV: Front Runner not available on these figures.');
  assert.equal(INDICATIVE_LINE, 'Indicative illustration only. Not an offer. Subject to status, valuation and lender criteria.');
  assert.doesNotMatch(copy, BANNED);
  assert.match(copy, /3 to 5 working days/);
  const source = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  assert.match(source, /PENDING_BYRON_COMPLIANCE_SIGNOFF/);
  assert.match(source, /PENDING_BYRON_SIGNOFF/);
  assert.match(source, /pending Byron's confirmation/);
  assert.match(source, /voice transcription/);
  const pricing = readFileSync(new URL('../lib/ff-frontrunner-pricing.js', import.meta.url), 'utf8');
  assert.match(pricing, /PLACEHOLDER_PENDING_NHF_FIGURES/);
});

test('the public section is the short declaration, and staff fields stay off it', () => {
  const client = frontRunnerSectionHtml({ assisted: false });
  const staff = frontRunnerSectionHtml({ assisted: true });
  assert.equal(staffFieldsVisible(''), false);
  assert.equal(staffFieldsVisible('?assisted=1'), true);
  assert.equal(staffFieldsVisible('?assisted=0'), false);
  assert.match(client, /Front Runner always requires any mandatory redemptions to be cleared first/);
  assert.match(client, /Legal allowance \(£\)/);
  assert.match(client, /Contingency \(£\)/);
  assert.match(client, /value="2000"/);
  assert.match(client, /value="5000"/);
  assert.match(client, new RegExp(SOLICITOR_OPTIONS[0]));
  assert.match(client, /more historic/);
  assert.match(client, /id="declared"/);
  assert.doesNotMatch(client, /checked/);
  assert.doesNotMatch(client, /Discussed with|Internal note|Jody Martin|describe the business use|majority of the mandatory redemptions|majority of the loan above/);
  assert.doesNotMatch(client, BANNED);
  assert.match(staff, /data-fr-staff="1"/);
  assert.match(staff, /Discussed with/);
  assert.match(staff, /Majority business use covered in discussion/);
  assert.deepEqual(FRONT_RUNNER_PRODUCT_NAMES, ['Jody Martin', 'Charlene Deals Now', 'Green Eco Funding', 'Certain Bridge', 'KPC']);
  for (const name of FRONT_RUNNER_PRODUCT_NAMES) assert.match(staff, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual(DISCUSSED_WITH_OPTIONS, ['Byron Hill', 'Chris']);
  const intro = introModalHtml();
  const speed = speedModalHtml();
  assert.match(intro, /role="dialog"/);
  assert.match(intro, /aria-modal="true"/);
  assert.match(intro, /Continue/);
  assert.match(speed, /fr-modal-teal/);
  assert.match(speed, /How fast can Front Runner complete/);
  assert.doesNotMatch(intro + speed, BANNED);
});

test('a saved Yes stores the clamped amount, combined LTV, gross loan and declaration', () => {
  const saved = validate({
    front_runner: 'Yes',
    front_runner_amount: '£50,000',
    front_runner_redemptions: 45000,
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    first_charge_status: 'Up to date',
    legal_allowance: 2000,
    contingency: 5000,
    solicitor_option: 'Panel solicitor',
    declared: true,
    declared_at: '2026-11-28T12:00:00.000Z',
    discussed_with: 'Byron Hill',
    internal_note: 'Majority business use covered in discussion',
    front_runner_product: 'Certain Bridge',
    front_runner_ltv: 99,
    front_runner_gross: 1,
  }, false, false);
  assert.equal(saved.errors.front_runner, undefined);
  assert.equal(saved.clean.front_runner, 'Yes');
  assert.equal(saved.clean.front_runner_amount, 50000);
  assert.equal(saved.clean.front_runner_ltv, 37.5);
  assert.equal(saved.clean.front_runner_gross, 247000);
  assert.equal(saved.clean.front_runner_redemptions, 45000);
  assert.equal(saved.clean.legal_allowance, 2000);
  assert.equal(saved.clean.contingency, 5000);
  assert.equal(saved.clean.solicitor_option, 'Panel solicitor');
  assert.equal(saved.clean.declared, true);
  assert.equal(saved.clean.declared_at, '2026-11-28T12:00:00.000Z');
  assert.equal(saved.clean.discussed_with, 'Byron Hill');
  assert.equal(saved.clean.front_runner_product, 'Certain Bridge');
  const fromCharges = validate({
    front_runner: 'Yes',
    front_runner_amount: 50000,
    front_runner_redemptions: 1,
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: 'Balance includes arrears',
    second_charges: 'Yes',
    second_charge_balance: 40000,
    charge_position: 'Second charge — current mortgage stays in place',
    legal_allowance: 2000,
    contingency: 5000,
  }, false, false);
  assert.equal(fromCharges.clean.front_runner_redemptions, 45000);
  assert.equal(fromCharges.clean.front_runner_gross, 247000);
  const declined = validate({ front_runner: 'No', front_runner_amount: 50000, front_runner_gross: 247000, declared: true }, false, false);
  assert.equal(declined.clean.front_runner, 'No');
  assert.equal(declined.clean.front_runner_amount, undefined);
  assert.equal(declined.clean.front_runner_gross, undefined);
  assert.equal(declined.clean.declared, undefined);
  const view = illustrateFromAnswers(saved.clean);
  assert.equal(view.picture.gross, 247000);
});

test('property answers and the illustration can be repeated on the lending options report in pounds', () => {
  const model = buildLorModel({
    snapshot: {
      address: '1 Test Street', postcode: 'SW1A 1AA', loan_amount: 200000,
      property_tenure: 'Leasehold', lease_years_remaining: 82,
      property_first_charge_status: 'Mortgage Expiring Within Three Months',
      property_second_charge_lender: 'HSBC UK',
      front_runner_gross: 247000, front_runner_redemptions: 45000,
    },
    versionNo: 1, diff: [], reference: 'TEST', createdAt: '2026-11-28',
  });
  assert.equal(model.compliance.ok, true, model.compliance.failures.join(','));
  assert.equal(checkLorText(model.text).ok, true);
  assert.match(model.text, /Tenure: Leasehold/);
  assert.match(model.text, /Years remaining on the lease: 82/);
  assert.match(model.text, /HSBC UK/);
  assert.match(model.text, /Mortgage Expiring Within Three Months/);
  assert.match(model.text, /gross loan £247,000/);
  assert.doesNotMatch(model.text, /interest rate|\bapr\b|12%|90 days/i);
});
