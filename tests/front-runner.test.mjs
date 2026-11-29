import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, SECOND_CHARGE_LENDER_OPTIONS } from '../lib/ff-schema.js';
import { BROKER_FEE_FLOOR, NHF_DEFAULT_TERM_MONTHS, applyStoredQuote, brokerFee, formatQuotePounds, priceNhf, quoteFrontRunner } from '../lib/ff-frontrunner-pricing.js';
import { FRONT_RUNNER_PRODUCT_NAMES, canonicalProduct } from '../lib/ff-frontrunner-staff.js';
import {
  BUSINESS_USE_CHECKBOX, BUSINESS_USE_INFO, DEFAULT_CONTINGENCY, DEFAULT_LEGAL_ALLOWANCE,
  DISCUSSED_WITH_OPTIONS, ELIGIBILITY_LINE, INDICATIVE_LINE, INTRO_POPUP, LENDER_CONFIRMATION,
  SLIDER_MIN, SOLICITOR_OPTIONS, SPEED_POPUP, TYPICAL_FRONT_RUNNER_AMOUNTS, UNAVAILABLE_LINE,
  BOOST_QUESTION, CONTINGENCY_QUESTION, FRONT_RUNNER_FOLLOW_ON, FRONT_RUNNER_TIMING, FRONT_RUNNER_TIMING_CAVEAT,
  MAIN_LOAN_COMPLETION_LABEL, MAIN_LOAN_PAYS, boostBreakdown, boostQuestionLine, clientResultLines, contingencyQuestionLine,
  borrowerFrontRunnerCash, chosenPocket, defaultSlider, declaredRedemptions, frontRunnerAmount, frontRunnerDiagramHtml, frontRunnerDue, frontRunnerFloor, frontRunnerOfferLine, pocketCap, frontRunnerPopupLines, frontRunnerSectionHtml, frontRunnerTeaserVisible, frontRunnerWalk, fundsNeededLine, illustrate, illustrateFromAnswers, loanScenarios, mainLoanPaysLine, pocketHeadline, receiveBreakdownLine, reconcileFrontRunner, renderLoanScenarios, renderRequirementsLetter, roundedFrontRunner, roundedPounds, routeComparisonHtml, shouldOpenFrontRunnerIntro, cashFlowBlock, boostYesOption, boostNoOption, storeRaisedMainLoan, FRONT_RUNNER_TEASER,
  introModalHtml, pocketFloor, sliderAllows, sliderMax, speedModalHtml, staffFieldsVisible, staticClientCopy,
} from '../lib/ff-front-runner.js';
import { BORROWER_TITLE, buildLorModel, checkLorText, lorSnapshot } from '../lib/lor-report.js';
import { renderScorecard } from '../lib/ff-finance.js';

const BANNED = /interest rate|monthly rate|\bapr\b|12\s*%|broker fee|\b90\s+days\b|three months|per month|\bpremium\b|starting figure|projected/i;

test('NHF pricing matches Byron\'s calculator sheet', () => {
  assert.equal(NHF_DEFAULT_TERM_MONTHS, 3);
  assert.equal(priceNhf(26000, 3).gross, 34059.25);
  assert.equal(priceNhf(95000, 3).gross, 122494.25);
  assert.equal(priceNhf(95000, 6).gross, 138588.5);
  const quoted = quoteFrontRunner({
    front_runner: 'Yes', front_runner_amount: 50000, front_runner_redemptions: 1,
    loan_amount: 200000, property_value: 400000, first_charge_balance: 100000,
    first_charge_status: 'Up to date', second_charges: 'Yes', second_charge_balance: 45000,
    legal_allowance: 2000, contingency: 5000,
  });
  assert.equal(quoted.pricedNet, 95000);
  assert.equal(quoted.formulaGross, 122494.25);
  assert.equal(quoted.grossLoan, 234494.25);
  assert.equal(quoted.netLoan, 200000);
  assert.equal(quoted.redemptions, 45000);
  const shown = [formatQuotePounds(quoted.netLoan), formatQuotePounds(quoted.grossLoan), formatQuotePounds(quoted.redemptions)].join('\n');
  assert.equal(shown.includes('£200,000'), true);
  assert.equal(shown.includes('£234,494.25'), true);
  assert.doesNotMatch(shown, /%|month|interest|fee/i);
});

test('broker fee is the higher of 12 percent of the net and £3,500', () => {
  assert.equal(BROKER_FEE_FLOOR, 3500);
  assert.equal(brokerFee(26000), 3500);
  assert.equal(priceNhf(26000, 3).brokerFee, 3500);
  assert.equal(priceNhf(26000, 3).gross, 34059.25);
  assert.equal(brokerFee(29166.67), 3500);
  assert.equal(priceNhf(29166.67, 3).brokerFee, 3500);
  assert.equal(brokerFee(100000), 12000);
  assert.equal(priceNhf(100000, 3).brokerFee, 12000);
  assert.equal(priceNhf(100000, 3).gross, 128934.25);
  const shown = formatQuotePounds(priceNhf(26000, 3).gross);
  assert.equal(shown, '£34,059.25');
  assert.doesNotMatch(shown, /%|month|fee|3,500/i);
});

test('slider max keeps the first charge plus the amount at or under 50% LTV', () => {
  assert.equal(sliderMax(400000, 100000), 100000);
  assert.equal(sliderMax(500000, 200000), 50000);
  assert.equal(sliderMax(300000, 80000), 70000);
  assert.equal(sliderMax(200000, 95000), 0);
  assert.equal(sliderMax(401000, 0), 200000);
  assert.equal(sliderMax(null, 0), 0);
  assert.equal(defaultSlider(100000), 0);
  assert.equal(defaultSlider(26000), 0);
  assert.equal(defaultSlider(20000), 0);
  assert.equal(pocketFloor(0), 26000);
  assert.equal(pocketFloor(45000), 0);
  assert.equal(pocketFloor(10000), 16000);
  assert.equal(frontRunnerFloor(0), 26000);
  assert.equal(frontRunnerFloor(45000), 45000);
  assert.equal(frontRunnerFloor(10000), 26000);
  for (const amount of TYPICAL_FRONT_RUNNER_AMOUNTS) assert.equal(sliderAllows(amount, 100000), true);
  assert.equal(sliderAllows(-1000, 100000), false);
  assert.equal(sliderAllows(0, 100000), true);
  assert.equal(sliderAllows(0, 100000, 45000), true);
  assert.equal(sliderAllows(10000, 100000, 10000), true);
  assert.equal(sliderAllows(16000, 100000, 10000), true);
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
  assert.equal(picture.gross, null);
  assert.equal(picture.netLoan, 200000);
  assert.equal(picture.laterNet, 150000);
  assert.equal(picture.ltv, 37.5);
  assert.equal(picture.maximum, 100000);
  const lines = clientResultLines(picture);
  assert.match(lines[0], /Front Runner £95,000 net repays as £95,000 gross/);
  assert.doesNotMatch(lines.join('\n'), /premium|£234,494|\.25|%/i);
  assert.doesNotMatch(lines.join('\n'), BANNED);
  const pocketExample = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 10000,
    redemptions: 45000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(pocketExample.cashToBorrower, 10000);
  assert.equal(pocketExample.frontRunnerTotal, 55000);
  assert.equal(pocketExample.frontRunnerTotal >= pocketExample.redemptions, true);
  const below = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: -5000,
    redemptions: 45000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(below.cashToBorrower, 0);
  assert.equal(below.frontRunnerTotal, 45000);
  const noRedemptions = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 0,
    redemptions: 0, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(noRedemptions.cashToBorrower, 0);
  assert.equal(noRedemptions.frontRunnerTotal, 26000);
  const smallClear = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 0,
    redemptions: 10000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(smallClear.cashToBorrower, 0);
  assert.equal(smallClear.frontRunnerTotal, 26000);
  assert.equal(frontRunnerFloor(smallClear.redemptions), 26000);
});

test('Byron\'s Front Runner pop-up leads with net and pocket, then the redemption split', () => {
  const withRedemptions = frontRunnerPopupLines({
    pocket: 30000,
    redemptions: 45000,
    items: [
      { label: 'Second charge (HMRC charge)', amount: 40000 },
      { label: 'mortgage arrears', amount: 5000 },
    ],
  });
  assert.equal(withRedemptions.net, 'FrontRunner £75,000 net paid now.');
  assert.equal(withRedemptions.pocket, 'In your pocket: £30,000');
  assert.equal(withRedemptions.amount, '£30,000');
  assert.equal(withRedemptions.showRedemptions, true);
  assert.equal(withRedemptions.clearing, '£45,000 clearing £40,000 second charge + £5,000 mortgage arrears');
  const none = frontRunnerPopupLines({ pocket: 30000, redemptions: 0, items: [] });
  assert.equal(none.net, 'FrontRunner £30,000 net paid now.');
  assert.equal(none.amount, '£30,000');
  assert.equal(none.showRedemptions, false);
  assert.equal(none.clearing, '');
  const page = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  assert.match(page, /fr-pocket-box/);
  assert.match(page, /id="frPocketFig"/);
  assert.match(page, /id="frRedemptions" hidden/);
});

test('an amount above the maximum is clamped before the gross loan is worked out', () => {
  const picture = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 150000,
    redemptions: 45000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(picture.amount, 55000);
  assert.equal(picture.starting, 100000);
  assert.equal(picture.ltv, 38.8);
});

test('a £300k first charge is not a mandatory redemption for Front Runner or a speed loan', () => {
  const accord = {
    loan_amount: 200000,
    property_value: 1200000,
    first_charge_balance: 300000,
    first_charge_lender: 'Accord',
    first_charge_status: 'In arrears',
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: 'Balance excludes arrears',
    second_charges: 'Yes',
    second_charge_balance: 40000,
    charge_position: 'First charge — replacing/clearing the current lender',
    redemption_structure: 'Add on top of requested amount',
    front_runner: 'Yes',
    front_runner_amount: 0,
    legal_buffer: '2000',
    contingency_buffer: '0',
    panel_solicitor_opt_in: 'Use the Posfin panel solicitor',
  };
  for (const charge_position of [
    'First charge — replacing/clearing the current lender',
    'Second charge — current mortgage stays in place',
    'Equitable charge / speed-loan route',
  ]) {
    const view = illustrateFromAnswers({ ...accord, charge_position });
    assert.equal(view.redemptions, 45000, charge_position);
    assert.notEqual(view.redemptions, 345000);
    assert.equal(view.picture.available, true);
    assert.equal(view.picture.cashToBorrower, 0);
    assert.equal(view.picture.frontRunnerTotal, 45000);
    assert.equal(view.picture.maximum, 300000);
  }
  assert.equal(chosenPocket(20000, { chosen: true, floor: 0, max: 255000, fallback: 0 }), 20000);
  assert.equal(chosenPocket(20000, { chosen: false, floor: 0, max: 255000, fallback: 0 }), 0);
  const still = loanScenarios(accord, 60000);
  assert.equal(still.withFrontRunner.pocket, 0);
  assert.equal(still.withFrontRunner.redemptions, 45000);
  assert.equal(still.withFrontRunner.frontRunner, 45000);
  assert.equal(still.withFrontRunner.raised, 247000);
  const moved = loanScenarios({ ...accord, front_runner_amount: 20000 }, 80000);
  assert.equal(moved.withFrontRunner.pocket, 20000);
  assert.equal(moved.withFrontRunner.frontRunner, 65000);
  assert.equal(moved.withFrontRunner.raised, 247000);
  const letter = renderRequirementsLetter(accord, { scenarios: renderLoanScenarios(accord, 60000), date: '29 November 2026' });
  assert.match(letter, /£200,000 requested \+ £45,000 redemptions = £245,000 facility/);
  assert.match(letter, /<span>In your pocket<\/span><strong>£0<\/strong>/);
  assert.doesNotMatch(letter, /£345,000|£545,000/);
  assert.match(letter, /To be cleared/);
  const saved = validate(accord, false, false);
  assert.equal(saved.clean.front_runner_redemptions, 45000);
  assert.equal(saved.clean.front_runner_total, 45000);
  assert.equal(saved.clean.front_runner_cash_to_borrower, 0);
  assert.equal(saved.clean.solicitor_option, 'Panel solicitor');
  assert.equal(saved.clean.panel_solicitor_opt_in, 'Use the Posfin panel solicitor');
});

test('client copy stays inside the compliance lines', () => {
  const copy = staticClientCopy().join('\n');
  assert.equal(INTRO_POPUP.title, 'You may qualify for a Front Runner product');
  assert.equal(INTRO_POPUP.highlight, 'Paid out in three to five days.');
  assert.equal(INTRO_POPUP.body, 'Based on your answers, you may qualify for our Front Runner product. Front Runner is available up to 50% loan-to-value (LTV). Subject to status, valuation and lender criteria.');
  assert.doesNotMatch(INTRO_POPUP.highlight + INTRO_POPUP.body, /\bmonth|term length|working days/i);
  assert.equal(INTRO_POPUP.button, 'Continue');
  assert.equal(SPEED_POPUP.title, 'How fast can Front Runner complete?');
  assert.equal(SPEED_POPUP.body, FRONT_RUNNER_TIMING);
  assert.equal(SPEED_POPUP.caveat, FRONT_RUNNER_TIMING_CAVEAT);
  assert.match(FRONT_RUNNER_TIMING_CAVEAT, /how quickly you respond\.$/);
  assert.equal(SPEED_POPUP.button, 'Continue');
  assert.equal(LENDER_CONFIRMATION, 'Indicative only. All figures and details must be confirmed by the lender.');
  assert.equal(BUSINESS_USE_INFO, 'Front Runner is for business use: the majority of the Front Runner loan must be used for business purposes.');
  assert.equal(BUSINESS_USE_CHECKBOX, 'I confirm that the majority of the Front Runner loan is for business use. This is my own declaration.');
  assert.equal(ELIGIBILITY_LINE, 'You may qualify for up to 50% LTV based on your equity');
  const css = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  assert.match(css, /\.fr-rule\{[^}]*background:#FDECEC[^}]*color:#3D2424/);
  assert.match(css, /\.fr-eligibility\{[^}]*background:#FBEFF1[^}]*color:#4A2A32/);
  assert.equal(UNAVAILABLE_LINE, 'Over 50% LTV: Front Runner not available on these figures.');
  assert.equal(INDICATIVE_LINE, 'Indicative illustration only. Not an offer. Subject to status, valuation and lender criteria.');
  assert.doesNotMatch(copy, BANNED);
  assert.match(copy, /three to five working days/);
  const source = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  assert.match(source, /PENDING_BYRON_COMPLIANCE_SIGNOFF/);
  assert.doesNotMatch(source, /KPC|Broka|12%|interest rate|FCA authorised/i);
  const pricing = readFileSync(new URL('../lib/ff-frontrunner-pricing.js', import.meta.url), 'utf8');
  assert.match(pricing, /NHF_DEFAULT_TERM_MONTHS = 3/);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /ff-frontrunner-pricing|KPC|12%/);
  assert.doesNotMatch(page, /Gross loan: \$\{|Net loan: \$\{/);
  assert.match(page, /borrowerFrontRunnerCash/);
  assert.match(readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8'), /We'll do our best to place a Front Runner/);
  assert.doesNotMatch(readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8'), /Front Runner premium/);
});

test('the public section is the short declaration, and staff fields stay off it', () => {
  const client = frontRunnerSectionHtml({ assisted: false });
  const staff = frontRunnerSectionHtml({ assisted: true });
  assert.equal(staffFieldsVisible(''), false);
  assert.equal(staffFieldsVisible('?assisted=1'), true);
  assert.equal(staffFieldsVisible('?assisted=0'), false);
  assert.match(client, /Front Runner clears your mandatory redemptions first: the second charge and any mortgage arrears\. Not the first charge\. Clearing the first mortgage is optional\./);
  assert.match(client, /Legal allowance \(£\)/);
  assert.match(client, /Contingency \(£\)/);
  assert.match(client, /value="2000"/);
  assert.match(client, /value="5000"/);
  assert.match(client, /id="frSolicitorChosen"/);
  assert.doesNotMatch(client, /id="solicitor_option"/);
  assert.match(client, /zero costs upfront and zero processing costs/);
  assert.match(client, /valuation costs, depending on the loan-to-value/);
  assert.match(client, /£1,560 on a regulated first charge loan/);
  assert.match(client, /deposit held on account by your solicitor/);
  assert.match(client, /offset against the solicitor&#39;s fees and comes back to you at completion/);
  assert.match(client, /id="frPocketHeadline"/);
  const diagram = frontRunnerDiagramHtml();
  assert.match(diagram, /id="frPocketClose"/);
  assert.match(diagram, /id="frPocketCloseAmount"/);
  assert.match(diagram, /paid into your account in the next <span class="fr-days-num">3–5<\/span> days/);
  assert.match(client, /id="frHeadlineRedemptions"/);
  assert.doesNotMatch(client, /fr-days-kicker/);
  assert.equal(pocketHeadline(20000, 45000).phrase, "paid out to you in");
  assert.equal(pocketHeadline(20000, 45000).amount, 20000);
  assert.equal(pocketHeadline(0, 45000).phrase, "of redemptions cleared in");
  assert.equal(pocketHeadline(0, 45000).amount, 45000);
  assert.equal(pocketHeadline(0, 0).mode, "none");
  assert.doesNotMatch(client, /more historic/);
  assert.match(client, /Indicative only\. All figures and details must be confirmed by the lender\./);
  assert.match(client, /class="btn btn-teal fr-how" id="openFrontRunnerDiagram"/);
  assert.match(client, /See how it would work/);
  assert.doesNotMatch(client, /openFrontRunnerDiagram" class="btn btn-ghost"/);
  assert.match(client, /id="declared"/);
  assert.doesNotMatch(client, /checked/);
  assert.doesNotMatch(client, /Discussed with|Internal note|Jody Martin|describe the business use|majority of the mandatory redemptions|majority of the loan above/);
  assert.doesNotMatch(client, BANNED);
  assert.match(staff, /data-fr-staff="1"/);
  assert.match(staff, /Discussed with/);
  assert.match(staff, /Majority business use covered in discussion/);
  assert.deepEqual(FRONT_RUNNER_PRODUCT_NAMES, ['Certain Bridge', 'Green Eco Funding', 'Now Capital', 'KPC', 'Jody Martin (name to confirm)']);
  assert.equal(canonicalProduct('Charlene Deals Now'), 'Now Capital');
  assert.equal(canonicalProduct('Jody Martin'), 'Jody Martin (name to confirm)');
  assert.equal(canonicalProduct('KPC'), 'KPC');
  assert.equal(canonicalProduct('A law firm LLP'), '');
  assert.doesNotMatch(client + staff, /KPC|Now Capital|Certain Bridge|Green Eco|Jody Martin/);
  assert.deepEqual(DISCUSSED_WITH_OPTIONS, ['Byron Hill', 'Chris']);
  const intro = introModalHtml();
  const speed = speedModalHtml();
  assert.match(intro, /role="dialog"/);
  assert.match(intro, /aria-modal="true"/);
  assert.match(intro, /Continue/);
  assert.match(intro, /class="fr-speed"/);
  assert.match(intro, /Paid out in three to five days\./);
  assert.match(speed, /fr-modal-teal/);
  assert.match(speed, /How fast can Front Runner complete/);
  assert.match(speed, /id="frSpeedDays"/);
  assert.match(speed, /fr-days-kicker">Typically/);
  assert.match(speed, /fr-days-line"><span class="fr-days-num[^>]*>3–5<\/span> working days when everything is clean/);
  assert.match(speed, /and there are no redemption delays/);
  assert.doesNotMatch(speed, /Typically three to five working days/);
  const costNote = "*This can also help you to advance, or help provide cash flow towards genuine processing costs if required, such as valuation, legals, nominal legals upfront, and any lender legal undertaking costs, which is typically a £1,500 deposit required on account.";
  assert.match(intro, new RegExp(costNote.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(frontRunnerDiagramHtml(), new RegExp(costNote.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(intro + speed, BANNED);
});

test('a saved Yes stores the clamped amount, combined LTV, gross loan and declaration', () => {
  const saved = validate({
    front_runner: 'Yes',
    front_runner_amount: '£50,000',
    front_runner_redemptions: 1,
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    first_charge_status: 'Up to date',
    second_charges: 'Yes',
    second_charge_balance: 45000,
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
  assert.equal(saved.clean.front_runner_amount, 95000);
  const lifted = validate({
    front_runner: 'Yes', front_runner_amount: 10000, loan_amount: 200000,
    property_value: 400000, first_charge_balance: 100000,
    charge_position: 'Second charge — current mortgage stays in place',
    first_charge_status: 'Up to date',
    second_charges: 'No', arrears: 'No', redemption_structure: 'Add on top of requested amount',
  }, false, false);
  assert.equal(lifted.clean.front_runner_cash_to_borrower, 10000);
  assert.equal(lifted.clean.front_runner_total, 26000);
  assert.equal(saved.clean.front_runner_cash_to_borrower, 50000);
  assert.equal(saved.clean.front_runner_total, 95000);
  assert.equal(saved.clean.front_runner_amount - saved.clean.front_runner_redemptions, saved.clean.front_runner_cash_to_borrower);
  assert.equal(saved.clean.front_runner_ltv, 37.5);
  applyStoredQuote(saved.clean);
  assert.equal(saved.clean.front_runner_gross, 95000);
  assert.notEqual(saved.clean.front_runner_gross, 122494.25);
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
    first_charge_status: 'In arrears',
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
  applyStoredQuote(fromCharges.clean);
  assert.equal(fromCharges.clean.front_runner_gross, 95000);
  assert.equal(fromCharges.clean.front_runner_cash_to_borrower, fromCharges.clean.front_runner_amount - fromCharges.clean.front_runner_redemptions);
  const declined = validate({ front_runner: 'No', front_runner_amount: 50000, front_runner_gross: 247000, declared: true }, false, false);
  assert.equal(declined.clean.front_runner, 'No');
  assert.equal(declined.clean.front_runner_amount, undefined);
  assert.equal(declined.clean.front_runner_gross, undefined);
  assert.equal(declined.clean.declared, undefined);
  assert.equal(declined.clean.front_runner_add_contingency, undefined);
  const added = validate({
    front_runner: 'Yes', front_runner_amount: 20000, loan_amount: 200000, property_value: 400000,
    first_charge_balance: 100000, front_runner_add_contingency: 'Yes',
  }, false, false);
  assert.equal(added.clean.front_runner_add_contingency, 'Yes');
  assert.equal(validate({ front_runner: 'Yes', loan_amount: 200000, property_value: 400000, first_charge_balance: 100000, front_runner_amount: 20000, front_runner_add_contingency: 'Maybe' }, false, false).clean.front_runner_add_contingency, undefined);
  assert.equal(validate({ front_runner: 'Yes', solicitor_option: 'Panel solicitor (more historic)' }, false, false).clean.solicitor_option, 'Panel solicitor');
  assert.equal(canonicalProduct('Charlene Deals Now'), 'Now Capital');
});

test('Byron\'s boost is £223,000 without contingency and £228,000 with it', () => {
  const plain = reconcileFrontRunner({ pocket: 30000, redemptions: 45000, mainNet: 200000, frGross: 96000, legal: 2000, contingency: 0 });
  assert.equal(plain.frNet, 75000);
  assert.equal(plain.cost, 21000);
  assert.equal(plain.boostedMain, 223000);
  const lines = boostBreakdown(plain);
  assert.equal(lines.original, '£200,000');
  assert.equal(lines.raised, '£223,000');
  assert.equal(lines.cost, 'FrontRunner cost £21,000');
  assert.equal(lines.legal, 'FrontRunner cost plus £2,000 legal allowance');
  assert.equal(lines.equation, 'Raised main loan £223,000 = £200,000 original + £21,000 FrontRunner cost + £2,000 legal allowance');
  const withContingency = reconcileFrontRunner({ pocket: 30000, redemptions: 45000, mainNet: 200000, frGross: 96000, legal: 2000, contingency: 5000 });
  assert.equal(withContingency.boostedMain, 228000);
  assert.equal(boostBreakdown(withContingency).equation, 'Raised main loan £228,000 = £200,000 original + £21,000 FrontRunner cost + £2,000 legal allowance + £5,000 contingency');
  assert.equal(boostQuestionLine(200000, 18854), 'Would you like to raise the main loan to cover the Front Runner cost? This way, after the £18,854* Front Runner cost, you still get your original £200,000.');
  const v13Gross = Math.round(priceNhf(65000).gross);
  const received = roundedFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: v13Gross });
  assert.equal(received.total, received.net + received.completion);
  assert.notEqual(received.total, received.gross + received.completion);
  assert.equal(mainLoanPaysLine(received.main, received.gross), `Main loan ${roundedPounds(received.main)} (${roundedPounds(received.main)} − ${roundedPounds(received.gross)}* Front Runner repaid = ${roundedPounds(received.completion)}) net pays off the FrontRunner gross of ${roundedPounds(received.gross)}*.`);
  assert.equal(receiveBreakdownLine({ net: received.net, left: received.completion, main: received.main, gross: received.gross, total: received.total }), `${roundedPounds(received.net)} Front Runner paid now + ${roundedPounds(received.completion)} left from your ${roundedPounds(received.main)} main loan after it repays the Front Runner (${roundedPounds(received.gross)}* gross) = ${roundedPounds(received.total)}.`);
  const stay = reconcileFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: v13Gross, legal: 2000, contingency: 0 });
  const raised = reconcileFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: v13Gross, legal: 2000, contingency: 5000 });
  assert.equal(boostYesOption({ raised: stay.boostedMain, legal: 2000, original: 200000 }), `Main loan becomes ${roundedPounds(stay.boostedMain)}, includes legal allowance, and you still get your ${roundedPounds(200000)} after the Front Runner is repaid.`);
  assert.equal(boostYesOption({ raised: raised.boostedMain, legal: 2000, original: 200000, contingency: 5000 }), `Main loan becomes ${roundedPounds(raised.boostedMain)}, includes legal allowance, and you still get your £200,000 after the Front Runner is repaid.`);
  assert.notEqual(stay.boostedMain, raised.boostedMain);
  assert.equal(boostNoOption({ original: received.main, total: received.total, gross: received.gross }), `Main loan stays at ${roundedPounds(received.main)} and you get ${roundedPounds(received.total)} after the Front Runner ${roundedPounds(received.gross)}* is repaid.`);
  assert.match(frontRunnerDiagramHtml(), /id="frBoostYesLabel"/);
  assert.match(frontRunnerDiagramHtml(), /id="frBoostNoLabel"/);
  const before = reconcileFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: 83854, legal: 2000, contingency: 0 });
  assert.equal(before.cost, 18854);
  assert.equal(before.boostedMain, 220854);
  assert.equal(before.original + before.cost + before.legal, 220854);
  const after = reconcileFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: 83854, legal: 2000, contingency: 5000 });
  assert.equal(after.boostedMain, 225854);
  assert.equal(after.original + after.cost + after.legal + after.contingency, 225854);
  const popup = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  assert.equal(popup.split('class="fr-compare"').length - 1, 1);
  assert.match(popup, /fr-compare-arrow/);
  assert.match(popup, /class="fr-optional">Optional</);
  assert.doesNotMatch(readFileSync(new URL('../lib/ff-schema.js', import.meta.url), 'utf8'), /contingency_yes:\{t:"select"[^}]*req:1/);
  assert.equal(contingencyQuestionLine(5000), 'Do you also want the £5,000 contingency added?');
  assert.equal(MAIN_LOAN_COMPLETION_LABEL, 'Main loan completion');
  assert.equal(FRONT_RUNNER_FOLLOW_ON, 'FrontRunner is recorded as a follow-on to your main loan.');
  const stored = storeRaisedMainLoan({
    front_runner: 'Yes', boost_yes: 'Yes', contingency_yes: 'No',
    loan_amount: 200000, front_runner_amount: 70000, front_runner_redemptions: 15000,
    legal_allowance: 2000, contingency: 5000,
  });
  assert.equal(stored.raised_main_loan, 217000);
  assert.equal(storeRaisedMainLoan({ ...stored, contingency_yes: 'Yes' }).raised_main_loan, 222000);
  const saved = validate({
    front_runner: 'Yes', boost_yes: 'Yes', contingency_yes: 'Yes', raised_main_loan: 1,
    front_runner_amount: 75000, loan_amount: 200000, property_value: 400000, first_charge_balance: 100000,
    charge_position: 'Second charge — current mortgage stays in place', first_charge_status: 'Up to date', second_charges: 'No', arrears: 'No',
    legal_allowance: 2000, contingency: 5000,
  }, false, false);
  assert.equal(saved.clean.boost_yes, 'Yes');
  assert.equal(saved.clean.contingency_yes, 'Yes');
  assert.equal(saved.clean.legal_allowance, 2000);
  applyStoredQuote(saved.clean);
  assert.equal(saved.clean.raised_main_loan, 200000 + (saved.clean.front_runner_redemptions || 0) + 2000 + 5000);
  assert.equal(saved.clean.boost_yes, 'Yes');
});

test('property answers and the illustration can be repeated on the lending options report in pounds', () => {
  const model = buildLorModel({
    snapshot: {
      address: '1 Test Street', postcode: 'SW1A 1AA', loan_amount: 200000,
      property_tenure: 'Leasehold', lease_years_remaining: 82,
      first_charge_status: 'Mortgage Expiring Within Three Months',
      second_charge_lender: 'HSBC UK',
      front_runner: 'Yes',
      charges_redemptions: 'Add on top of requested amount',
      legal_allowance: '2000',
      contingency: 'Not sure',
      solicitor_choice: 'Panel solicitor',
    },
    versionNo: 1, diff: [], reference: 'TEST', createdAt: '2026-11-28',
  });
  assert.equal(model.compliance.ok, true, model.compliance.failures.join(','));
  assert.equal(checkLorText(model.text).ok, true);
  assert.match(model.text, /Tenure: Leasehold/);
  assert.match(model.text, /Years remaining on the lease: 82/);
  assert.match(model.text, /HSBC UK/);
  assert.match(model.text, /Mortgage Expiring Within Three Months/);
  assert.match(model.text, /Front Runner: Yes/);
  assert.match(model.text, /This Front Runner is an unregulated product, so the statutory protections that apply to regulated credit do not apply to it/);
  assert.match(model.text, /YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT/);
  assert.match(model.text, /Credentials: https:\/\/posfincapital.com\/credentials/);
  const popup = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  assert.match(popup, /Posfin Capital is authorised and regulated as a credit broker\. This Front Runner is an unregulated product, so the statutory protections that apply to regulated credit do not apply to it\./);
  assert.doesNotMatch(popup, /statutory protections that apply to that status still apply/);
  assert.match(popup, /Your home may be repossessed if you do not keep up repayments on a mortgage or any other debt secured on it\./);
  assert.match(model.text, /Charges and redemptions: Add on top of requested amount/);
  assert.match(model.text, /Solicitor choice: Panel solicitor/);
  assert.doesNotMatch(model.text, /247,?000|interest rate|\bapr\b|12%|90 days/i);
  assert.match(model.text, /Main loan only \(no Front Runner\)/);
  assert.match(model.text, /With Front Runner/);
  assert.doesNotMatch(model.text, /Your choice|recommended/i);
});

test('the scorecard shows both loan scenarios at equal weight and keeps the original ask', () => {
  const answers = {
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    first_charge_status: 'In arrears',
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: 'Balance includes arrears',
    second_charges: 'Yes',
    second_charge_balance: 40000,
    charge_position: 'Second charge — current mortgage stays in place',
    redemption_structure: 'Add on top of requested amount',
    legal_buffer: '2000',
    contingency_buffer: '0',
    front_runner: 'Yes',
    front_runner_cash_to_borrower: 20000,
  };
  const gross = Math.round(priceNhf(65000).gross);
  const without = loanScenarios(answers, gross);
  assert.equal(without.mainOnly.amount, 200000);
  assert.equal(without.withFrontRunner.pocket, 20000);
  assert.equal(without.withFrontRunner.redemptions, 45000);
  assert.equal(without.withFrontRunner.frontRunner, 65000);
  assert.equal(without.withFrontRunner.raised, 247000);
  assert.equal(answers.loan_amount, 200000);
  assert.equal(loanScenarios(answers, null).withFrontRunner.raised, 247000);
  assert.equal(loanScenarios(answers, null).withFrontRunner.frontRunner, 65000);
  assert.equal(loanScenarios(answers, null).withFrontRunner.redemptions, 45000);
  assert.equal(loanScenarios(answers, null).withFrontRunner.pocket, 20000);
  assert.equal(loanScenarios(answers, undefined).withFrontRunner.raised, 247000);
  assert.equal(loanScenarios({ ...answers, front_runner_gross: null }, null).withFrontRunner.raised, 247000);
  assert.match(renderLoanScenarios(answers, null), /Front Runner<\/span><strong>£65,000<\/strong>/);
  const chosenWithoutPocket = { ...answers, front_runner: 'Yes' };
  delete chosenWithoutPocket.front_runner_cash_to_borrower;
  const fromInputs = loanScenarios(chosenWithoutPocket, null);
  assert.equal(fromInputs.withFrontRunner.redemptions, 45000);
  assert.equal(fromInputs.withFrontRunner.pocket, 0);
  assert.equal(fromInputs.withFrontRunner.frontRunner, 45000);
  assert.equal(fromInputs.withFrontRunner.raised, 247000);
  assert.match(renderScorecard(answers, { scenarios: renderLoanScenarios(answers, null) }), /source your main loan terms and your Front Runner in parallel/);
  const pending = renderLoanScenarios(answers, null);
  assert.match(pending, /£247,000/);
  assert.match(pending, /Redemptions cleared on your behalf: £45,000/);
  assert.match(pending, /Redemptions cleared separately: £45,000/);
  assert.equal(pending.split("Redemptions cleared separately").length - 1, 1);
  assert.doesNotMatch(pending, /£137,000|£181,146|£220,854/);
  const html = renderScorecard(answers, { scenarios: renderLoanScenarios(answers, gross) });
  assert.match(html, /<span>Amount you requested<\/span><strong>£200,000<\/strong>/);
  assert.match(html, /Main loan only \(no Front Runner\)/);
  assert.match(html, /With Front Runner/);
  assert.match(html, /£247,000/);
  assert.match(html, /£65,000/);
  assert.match(html, /£45,000/);
  assert.match(html, /£20,000/);
  assert.deepEqual([...html.matchAll(/<article class="([^"]+)">/g)].map((match) => match[1]), ['loan-scenario', 'loan-scenario']);
  assert.doesNotMatch(html, /Your choice|recommended|interest rate|\b90\s+days\b|\b[1-3]\s+months\b/i);
  const withContingency = renderLoanScenarios({ ...answers, contingency_yes: 'Yes' }, gross);
  assert.match(withContingency, /£252,000/);
  assert.match(withContingency, /£200,000/);
  assert.equal(loanScenarios({ ...answers, contingency_yes: 'Yes' }, gross).withFrontRunner.raised, 252000);
  const untouched = { ...answers, front_runner: '', front_runner_amount: '0' };
  delete untouched.front_runner_cash_to_borrower;
  const open = renderLoanScenarios(untouched, gross);
  assert.match(open, /Main loan only \(no Front Runner\)/);
  assert.match(open, /With Front Runner/);
  assert.match(open, /£200,000/);
  assert.match(open, /£45,000/);
  assert.equal(loanScenarios(untouched, gross).withFrontRunner.raised, null);
  assert.equal(untouched.loan_amount, 200000);
  assert.doesNotMatch(open, /£220,854|Your choice|recommended/i);
  const timed = { ...answers, timescale: "Within 2 weeks" };
  const withTiming = renderLoanScenarios(timed, gross);
  assert.equal(fundsNeededLine("Within 2 weeks"), "Funds needed: Within 2 weeks");
  assert.match(withTiming, /class="loan-urgency">Funds needed: Within 2 weeks/);
  assert.match(withTiming, /£20,000<\/span><span class="fr-days-line">paid out to you in <span class="fr-days-num">3–5<\/span> working days/);
  assert.match(withTiming, /Main loan £200,000 net pays off the Front Runner gross of £65,000\*/);
  assert.match(withTiming, /\(£200,000 minus £65,000\* Front Runner repaid = £135,000\)/);
  assert.match(withTiming, /Guide only\. Final figures are confirmed in your lender(&#39;|')s offer\./);
  assert.match(withTiming, /Now, when the main loan completes, this is what happens:/);
  assert.match(withTiming, /Your £200,000 main loan completes\./);
  assert.match(withTiming, /The Front Runner \(£65,000\*\) is repaid from it straight away\./);
  assert.match(withTiming, /That leaves you with £135,000\./);
  assert.doesNotMatch(withTiming, /Main loan completion: that leaves/);
  assert.match(withTiming, /Total you receive: £155,000/);
  assert.match(withTiming, /Redemptions cleared on your behalf: £45,000/);
  assert.doesNotMatch(withTiming, /The premium of the Front Runner/);
  const mainCard = withTiming.slice(withTiming.indexOf("Main loan only"), withTiming.indexOf("With Front Runner"));
  const withCard = withTiming.slice(withTiming.indexOf("With Front Runner"));
  assert.match(mainCard, /Funds needed: Within 2 weeks/);
  assert.doesNotMatch(mainCard, /fr-pocket-headline|Cost of Front Runner/);
  assert.match(withCard, /fr-pocket-headline/);
  assert.doesNotMatch(withCard, /Funds needed/);
  const withoutFrontRunner = renderLoanScenarios({ ...timed, front_runner: "No" }, gross);
  assert.match(withoutFrontRunner, /Funds needed: Within 2 weeks/);
  assert.doesNotMatch(withoutFrontRunner, /fr-pocket-headline|Cost of Front Runner/);
  const css = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  assert.match(css, /\.loan-scenarios\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  const twoCol = css.indexOf(".loan-scenarios{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)");
  const stacked = css.lastIndexOf(".loan-scenarios{grid-template-columns:minmax(0,1fr)}");
  assert.ok(stacked > twoCol);
  const snap = lorSnapshot({
    lead: { answers: { ...answers, contingency_yes: 'Yes' } },
    subject: { address: '1 Test Street', postcode: 'SW1A 1AA' },
    avm: {}, comps: [], portals: {},
  });
  const report = buildLorModel({ snapshot: snap, versionNo: 1, diff: [], reference: 'TEST', createdAt: '2026-11-29' });
  assert.equal(report.compliance.ok, true, report.compliance.failures.join(','));
  assert.match(report.text, /Main loan only \(no Front Runner\)/);
  assert.match(report.text, /Amount you requested: £200,000/);
  assert.match(report.text, /With Front Runner/);
  assert.match(report.text, /Raised main loan: £252,000/);
  assert.match(report.text, /Front Runner: £65,000/);
  assert.match(report.text, /Redemptions: £45,000/);
  assert.match(report.text, /In your pocket: £20,000/);
  assert.match(report.text, /Left after the Front Runner is repaid: £135,000/);
  assert.match(report.text, /Total you receive: £155,000/);
  assert.match(report.text, /Redemptions cleared on your behalf: £45,000/);
  assert.match(report.text, /not included/);
  assert.match(report.text, /Both routes leave you with the same £200,000; the Front Runner route adds speed\./);
  assert.doesNotMatch(report.text, /Your choice|recommended|interest rate|\b90 days\b/i);
  const plain = lorSnapshot({
    lead: { answers },
    subject: { address: '1 Test Street', postcode: 'SW1A 1AA' },
    avm: {}, comps: [], portals: {},
  });
  assert.match(plain.scenario_raised, /£247,000/);
  assert.match(plain.scenario_main_amount, /£200,000/);
});

test('the final page is a scorecard and hides the under-80 lease flag', () => {
  const answers = {
    full_name: 'Ada Borrower',
    asset_type: 'Residential',
    residential_type: 'House',
    square_footage: 1200,
    property_tenure: 'Leasehold',
    lease_years_remaining: 79,
    lease_extension_flag: true,
    lease_extension_reason: 'Lease under 80 years: discuss lease extension',
    property_value: 400000,
    security_address: '1 Test Street, London, SW6 5AA',
    security_postcode: 'SW6 5AA',
    loan_amount: 200000,
    first_charge_balance: 100000,
    first_charge_lender: 'Test Lender',
    first_charge_status: 'In arrears',
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: 'Balance includes arrears',
    second_charges: 'Yes',
    second_charge_provider: 'HMRC charge',
    second_charge_balance: 40000,
    charge_position: 'Second charge — current mortgage stays in place',
    redemption_structure: 'Add on top of requested amount',
    legal_buffer: '2000',
    contingency_buffer: '0',
    timescale: 'As soon as possible',
    front_runner: 'Yes',
    front_runner_cash_to_borrower: 20000,
  };
  const gross = Math.round(priceNhf(65000).gross);
  const html = renderRequirementsLetter(answers, {
    scenarios: renderLoanScenarios(answers, gross),
    date: '29 November 2026',
  });
  assert.match(html, /src="\/logo.png"/);
  assert.match(html, /aria-label="Scorecard — Back-to-back \(Front Runner \+ Main Bridge\)"/);
  assert.match(html, /<h2>Scorecard — Back-to-back \(Front Runner \+ Main Bridge\)<\/h2>/);
  assert.doesNotMatch(html, /Letter of Requirements/);
  assert.match(html, /29 November 2026/);
  assert.match(html, /Ada Borrower/);
  assert.match(html, /1\. Primary security/);
  assert.equal(html.split("SW6 5AA").length - 1, 1);
  assert.match(html, /Residential, House/);
  assert.match(html, /1,200 sq ft/);
  assert.match(html, /Leasehold/);
  assert.match(html, /79 years remaining/);
  assert.match(html, /£400,000/);
  assert.doesNotMatch(html, /discuss lease extension|under 80|lease_extension/i);
  assert.match(html, /2\. Existing charges/);
  assert.match(html, /First charge — Test Lender — £100,000 — Stays in place/);
  assert.match(html, /Second charge — HMRC charge — £40,000 — to be cleared/);
  assert.match(html, /3\. Facility requirements/);
  assert.match(html, /Amount requested/);
  assert.match(html, /£200,000/);
  assert.match(html, /Mandatory redemptions are added on top/);
  assert.match(html, /£45,000/);
  assert.match(html, /£5,000/);
  assert.match(html, /In your pocket/);
  assert.match(html, /Legal allowance/);
  assert.match(html, /£2,000/);
  assert.match(html, /Contingency/);
  assert.match(html, /4\. Funding scenarios/);
  assert.match(html, /Main loan only \(no Front Runner\)/);
  assert.match(html, /With Front Runner/);
  assert.match(html, /£247,000/);
  assert.equal([...html.matchAll(/<article class="loan-scenario">/g)].length, 2);
  assert.doesNotMatch(html, /5\. Urgency/);
  assert.match(html, /Funds needed: As soon as possible/);
  assert.match(html, /paid out to you in <span class="fr-days-num">3–5<\/span> working days/);
  assert.match(html, /Your home may be repossessed if you do not keep up repayments on a mortgage or any other debt secured on it\./);
  assert.match(html, /Posfin Capital is authorised and regulated as a credit broker\. This Front Runner is an unregulated product, so the statutory protections that apply to regulated credit do not apply to it\./);
  assert.doesNotMatch(html, /Your choice|recommended|interest rate|\b90\s+days\b/i);
  assert.equal(answers.loan_amount, 200000);
  const calm = renderRequirementsLetter({ ...answers, timescale: 'Flexible — no immediate pressure' }, {
    scenarios: renderLoanScenarios(answers, gross),
    date: '29 November 2026',
  });
  assert.doesNotMatch(calm, /5\. Urgency/);
  const soon = renderRequirementsLetter({ ...answers, timescale: 'Within 2 weeks' }, { scenarios: renderLoanScenarios({ ...answers, timescale: 'Within 2 weeks' }, gross), date: '29 November 2026' });
  assert.match(soon, /Funds needed: Within 2 weeks/);
  assert.doesNotMatch(soon, /5\. Urgency/);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /step>=4\) return renderRequirementsLetter/);
  assert.match(page, /Your scorecard is saved/);
  assert.match(page, /Your Lending Options Report has been prepared/);
  assert.equal(BORROWER_TITLE, 'Lending Options Report');
  const footer = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  assert.match(footer, /YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT\./);
});

test('a £70,000 Front Runner gross leaves £130,000 and totals £185,000, and every surface uses that sum', () => {
  const sums = reconcileFrontRunner({ pocket: 55000, redemptions: 0, mainNet: 200000, frGross: 70000, legal: 2000 });
  assert.equal(sums.otherTotal, 0);
  assert.equal(sums.left, 130000);
  assert.equal(sums.totalReceived, 185000);
  assert.equal(sums.cost, 15000);
  assert.equal(sums.paidNow + (sums.mainNet - sums.frGross - sums.otherTotal), sums.totalReceived);
  assert.equal(sums.cost, sums.frGross - sums.paidNow);
  assert.equal(sums.raised, 217000);
  const story = roundedFrontRunner({ pocket: 55000, redemptions: 0, mainNet: 200000, frGross: 70000 });
  const walk = frontRunnerWalk({ pocket: 55000, redemptions: 15000, mainNet: 200000 });
  assert.equal(story.completion, sums.left);
  assert.equal(story.total, sums.totalReceived);
  assert.equal(story.cost, sums.cost);
  assert.equal(walk.extra, 130000);
  assert.equal(walk.total, 185000);
  assert.equal(walk.premium, 15000);
  assert.equal(walk.gross, 70000);
  const flow = cashFlowBlock(200000, 55000, 70000);
  assert.match(flow, /£130,000/);
  assert.match(flow, /£185,000/);
  assert.match(flow, /Redemptions cleared on your behalf: £15,000/);
  assert.doesNotMatch(flow, /£129,000|£184,000/);
  assert.equal(mainLoanPaysLine(200000, 70000), 'Main loan £200,000 (£200,000 − £70,000* Front Runner repaid = £130,000) net pays off the FrontRunner gross of £70,000*.');
  assert.match(boostNoOption({ original: 200000, total: sums.totalReceived, gross: 70000 }), /you get £185,000/);
  const exact = priceNhf(55000).gross;
  const nh = reconcileFrontRunner({ pocket: 55000, redemptions: 0, mainNet: 200000, frGross: exact, legal: 2000 });
  assert.equal(exact, 70974.25);
  assert.equal(nh.frGross, 70974);
  assert.equal(nh.left, 129026);
  assert.equal(nh.totalReceived, 184026);
  assert.equal(nh.cost, 15974);
  assert.equal(nh.raised, 217974);
  assert.equal(nh.paidNow + (nh.mainNet - nh.frGross - nh.otherTotal), nh.totalReceived);
  const roundedFlow = cashFlowBlock(200000, 55000, exact);
  assert.match(roundedFlow, /Front Runner gross £70,974\.25 rounds to £70,974\*\./);
  assert.match(roundedFlow, /£129,026/);
  assert.match(roundedFlow, /£184,026/);
  const deducted = reconcileFrontRunner({
    pocket: 55000, redemptions: 0, mainNet: 200000, frGross: 70000,
    otherDeductions: [{ label: 'Legal allowance', amount: 1000 }],
  });
  assert.equal(deducted.left, 129000);
  assert.equal(deducted.totalReceived, 184000);
  assert.equal(deducted.paidNow + (deducted.mainNet - deducted.frGross - deducted.otherTotal), deducted.totalReceived);
  assert.match(cashFlowBlock(200000, 55000, 70000, { otherDeductions: [{ label: 'Legal allowance', amount: 1000 }] }), /Legal allowance: £1,000/);
  const cards = routeComparisonHtml({ original: 200000, raised: nh.raised, paidNow: 55000, cost: nh.cost, legal: 2000 });
  assert.match(cards, /Main loan only, no Front Runner/);
  assert.match(cards, /£200,000/);
  assert.match(cards, /Raised main loan with Front Runner/);
  assert.match(cards, /£217,974\*/);
  assert.match(cards, /Nets you £200,000 after the Front Runner is repaid, plus a fast payout of £55,000 in 3–5 days\./);
  assert.match(cards, /Both routes leave you with the same £200,000; the Front Runner route adds speed\./);
  assert.match(cards, /£217,974\* = £200,000 requested \+ £15,974\* Front Runner cost \+ £2,000 legal allowance\./);
  const waiting = routeComparisonHtml({ original: 200000, raised: null, paidNow: 55000, cost: null, legal: 2000 });
  assert.match(waiting, /Raised main loan with Front Runner/);
  assert.match(waiting, /To confirm/);
  assert.doesNotMatch(waiting, /£0|−£|£147,000/);
  const negative = routeComparisonHtml({ original: 200000, raised: 147000, paidNow: 55000, cost: -55000, legal: 2000 });
  assert.match(negative, /To confirm/);
  assert.doesNotMatch(negative, /£147,000|−£55,000/);
  assert.match(frontRunnerSectionHtml(), /id="frRouteCompare"/);
  const scenarios = loanScenarios({
    loan_amount: 200000, property_value: 400000, legal_buffer: '2000', contingency_buffer: '0',
    front_runner: 'Yes', front_runner_cash_to_borrower: 55000, front_runner_redemptions: 0,
    charge_position: 'Second charge — current mortgage stays in place', first_charge_status: 'Up to date', second_charges: 'No', arrears: 'No',
    redemption_structure: 'Add on top of requested amount',
  }, exact);
  assert.equal(scenarios.withFrontRunner.raised, 202000);
  assert.notEqual(scenarios.withFrontRunner.raised, nh.raised);
});

test('Front Runner figures wait for the borrowing answers, then use one redemption total', () => {
  const urgent = {
    timescale: 'As soon as possible', loan_amount: 200000, property_value: 800000,
    first_charge_balance: 200000, front_runner: 'Yes', front_runner_amount: 0,
  };
  assert.equal(frontRunnerDue(urgent).due, false);
  assert.equal(declaredRedemptions(urgent), null);
  assert.equal(frontRunnerTeaserVisible(urgent, 'The loan'), true);
  assert.equal(frontRunnerTeaserVisible(urgent, 'Existing borrowing'), true);
  assert.equal(frontRunnerTeaserVisible(urgent, 'Credit & consent'), false);
  assert.equal(frontRunnerTeaserVisible({ ...urgent, timescale: 'Within a month' }, 'The loan'), false);
  const unknown = illustrate({ propertyValue: 800000, firstCharge: 200000, frontRunnerNet: 0, redemptions: null, netAsk: 200000 });
  assert.equal(unknown.available, false);
  assert.equal(unknown.cashToBorrower, null);
  assert.notEqual(unknown.frontRunnerTotal, 26000);

  const byron = {
    ...urgent,
    charge_position: 'Not sure — please advise',
    first_charge_status: 'Up to date',
    second_charges: 'Yes',
    second_charge_balance: 15000,
    front_runner_cash_to_borrower: 55000,
    front_runner_redemptions: 1,
  };
  assert.equal(declaredRedemptions(byron), 15000);
  const view = illustrateFromAnswers(byron);
  assert.equal(view.redemptions, 15000);
  assert.equal(view.picture.cashToBorrower, 55000);
  assert.equal(view.picture.starting, 70000);
  const cash = borrowerFrontRunnerCash({ pocket: 55000, redemptions: 15000, mainNet: 200000, legal: 2000 });
  assert.equal(cash.cost, 15000);
  assert.equal(cash.left, 130000);
  assert.equal(cash.totalReceived, 185000);
  assert.equal(cash.frGross, 70000);
  assert.equal(cash.raised, 217000);
  assert.notEqual(cash.frGross, priceNhf(70000).gross);

  const html = frontRunnerSectionHtml();
  assert.equal(FRONT_RUNNER_TEASER, "Subject to your equity, there may be an option for a faster payout while your main loan is arranged. We call it the Front Runner. We'll show the figures once we know about any arrears and second charges.");
  const teaser = html.slice(html.indexOf('id="frTeaser"'), html.indexOf('id="frFigures"'));
  assert.equal(teaser.includes('£'), false);
  assert.match(teaser, /We(?:'|&#39;)ll show the figures once we know about any arrears and second charges/);
  const first = shouldOpenFrontRunnerIntro({ due: true, signature: 'ready', openedSignature: '', commit: false });
  assert.equal(first.open, true);
  const same = shouldOpenFrontRunnerIntro({ due: true, signature: 'ready', openedSignature: first.openedSignature, commit: true });
  assert.equal(same.open, false);
  const typing = shouldOpenFrontRunnerIntro({ due: true, signature: 'changed', openedSignature: same.openedSignature, commit: false });
  assert.equal(typing.open, false);
  const committed = shouldOpenFrontRunnerIntro({ due: true, signature: 'changed', openedSignature: typing.openedSignature, commit: true });
  assert.equal(committed.open, true);
  assert.equal(committed.clearSeen, true);
  const back = shouldOpenFrontRunnerIntro({ due: true, signature: 'ready', openedSignature: committed.openedSignature, commit: true });
  assert.equal(back.open, true);
  assert.equal(back.clearSeen, true);
  assert.equal(frontRunnerAmount(0, 0), 26000);
  assert.equal(frontRunnerAmount(5000, 0), 26000);
  assert.equal(frontRunnerAmount(45000, 0), 45000);
  assert.equal(frontRunnerAmount(45000, 30000), 75000);
  const minimum = illustrate({ propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 0, redemptions: 5000, netAsk: 200000 });
  assert.equal(minimum.frontRunnerTotal, 26000);
  assert.equal(minimum.starting, 26000);
  assert.equal(minimum.cashToBorrower, 0);
  assert.equal(pocketCap(100000, 45000), 55000);
  assert.equal(pocketCap(100000, 0), 100000);
  assert.equal(pocketCap(100000, 5000) + 5000 <= 100000, true);
  assert.match(frontRunnerOfferLine(0, 0), /£26,000 now \(the minimum\)/);
  assert.match(frontRunnerOfferLine(0, 0), /Nothing has been chosen for your pocket yet/);
  assert.doesNotMatch(frontRunnerOfferLine(0, 0), /in your pocket/);
  assert.match(frontRunnerOfferLine(5000, 0), /£5,000 clearing redemptions and £21,000 available/);
  assert.match(frontRunnerOfferLine(45000, 0), /£45,000 now, with £45,000 clearing redemptions/);
  assert.match(frontRunnerOfferLine(45000, 30000), /£75,000 now \(£45,000 clearing redemptions and £30,000 in your pocket\)/);
  const minimumCash = borrowerFrontRunnerCash({ pocket: 0, redemptions: 5000, mainNet: 200000, legal: 2000 });
  assert.equal(minimumCash.frGross, 26000);
  assert.equal(minimumCash.cost, 5000);
  assert.equal(minimumCash.left, 174000);
  assert.equal(minimumCash.available, 21000);
  assert.equal(minimumCash.totalReceived, 195000);
  assert.equal(minimumCash.raised, 207000);
  const minimumScorecard = renderLoanScenarios({
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    first_charge_status: 'In arrears',
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    second_charges: 'No',
    charge_position: 'Second charge — current mortgage stays in place',
    redemption_structure: 'Add on top of requested amount',
    legal_buffer: '2000',
    contingency_buffer: '0',
    front_runner: 'Yes',
    front_runner_cash_to_borrower: 0,
  }, null);
  assert.match(minimumScorecard, /The Front Runner \(£26,000\*\) is repaid from it straight away/);
  assert.match(minimumScorecard, /That leaves you with £174,000/);
  assert.doesNotMatch(minimumScorecard, /That leaves you with £195,000/);
  assert.match(minimumScorecard, /£21,000 available plus £174,000 left/);
  assert.match(minimumScorecard, /Total you receive: £195,000/);
  assert.match(minimumScorecard, /Redemptions cleared on your behalf: £5,000/);
  assert.match(minimumScorecard, /£200,000 requested \+ £5,000 redemptions = £205,000 facility\. Raised main loan £207,000 = £205,000 facility \+ £2,000 legal allowance/);
  assert.match(minimumScorecard, /Front Runner<\/span><strong>£26,000<\/strong>/);
  assert.equal(borrowerFrontRunnerCash({ pocket: null, redemptions: null, mainNet: 200000 }), null);
  assert.equal(borrowerFrontRunnerCash({ pocket: 55000, redemptions: null, mainNet: 200000 }), null);
  assert.equal(borrowerFrontRunnerCash({ pocket: 55000, redemptions: 15000, mainNet: null }), null);
});
