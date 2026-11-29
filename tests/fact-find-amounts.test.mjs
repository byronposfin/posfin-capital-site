import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../lib/ff-schema.js';
import { normaliseUkMobile } from '../lib/ff-uk.js';
import { PINNED_SECOND_CHARGES, lenderGroups, loanAmountProblem, loanAmountSteps } from '../lib/ff-choices.js';
import { frontRunnerWalk, illustrate, reconcileFrontRunner } from '../lib/ff-front-runner.js';
import { priceNhf } from '../lib/ff-frontrunner-pricing.js';

test('the amount the borrower wants to receive starts at £100,000 in £5,000 steps', () => {
  const steps = loanAmountSteps();
  assert.equal(steps[0], 100000);
  assert.equal(steps[1], 105000);
  assert.equal(steps.at(-1), 100000000);
  assert.equal(steps.includes(26000), false);
  assert.equal(loanAmountProblem(100000), '');
  assert.equal(loanAmountProblem(105000), '');
  assert.equal(loanAmountProblem(95000), 'Minimum loan is £100,000, in £5,000 steps.');
  assert.equal(loanAmountProblem(102000), 'Minimum loan is £100,000, in £5,000 steps.');
  assert.equal(loanAmountProblem(100000001), 'Enter an amount up to £100,000,000.');
  assert.match(validate({ loan_amount: 26000 }, true, false).errors.loan_amount, /£100,000/);
  assert.equal(validate({ loan_amount: 100000 }, false, false).errors.loan_amount, undefined);
});

test('page-four second-charge names keep HMRC and council tax pinned first', () => {
  assert.deepEqual(PINNED_SECOND_CHARGES, ['HMRC', 'Council tax (borough council)']);
  const groups = lenderGroups(true);
  assert.deepEqual(groups[0], ['Common second charges', ['HMRC', 'Council tax (borough council)']]);
  assert.equal(groups[0][1][0], 'HMRC');
  assert.equal(groups[0][1][1], 'Council tax (borough council)');
});

test('a saved lead keeps one lender, a real phone, lease flag, home, AST and expiry', () => {
  assert.equal(normaliseUkMobile('(07773339444'), '07773339444');
  assert.equal(validate({ phone: '(07773339444' }, false, false).clean.phone, '07773339444');
  const lease = validate({ asset_type: 'Residential', property_tenure: 'Leasehold', lease_years_remaining: '85' }, false, false);
  assert.equal(lease.clean.lease_extension_flag, false);
  assert.equal(Object.hasOwn(lease.clean, 'lease_extension_flag'), true);
  assert.equal(validate({ asset_type: 'Residential', property_tenure: 'Leasehold', lease_years_remaining: '79' }, false, false).clean.lease_extension_flag, true);
  const home = validate({
    asset_type: 'Residential', purpose: 'Property purchase', security_address: '53, CHESILTON ROAD, LONDON, SW6 5AA',
    home_same_as_security: 'Yes', rental_status: 'Let', ast_available: 'No',
    property_first_charge_status: 'Mortgage expired', first_charge_expiry_month: '2024-06',
    property_second_charge_lender: 'Barclays', second_charge_lender: 'HMRC charge', second_charges: 'Yes', second_charge_balance: 1000,
    first_charge_status: 'In arrears',
  }, false, false);
  assert.equal(home.clean.home_address, '53, CHESILTON ROAD, LONDON, SW6 5AA');
  assert.equal(home.clean.ast_available, 'No');
  assert.equal(home.clean.first_charge_expiry_month, '2024-06');
  assert.equal(home.clean.second_charge_lender, 'HMRC charge');
  assert.equal(home.clean.property_second_charge_lender, undefined);
  assert.equal(home.clean.first_charge_status, 'In arrears');
  assert.equal(home.clean.property_first_charge_status, 'Mortgage expired');
  assert.equal(validate({ rental_status: 'Not let', ast_available: 'Yes' }, false, false).clean.ast_available, undefined);
});

test('the Front Runner walk reconciles in whole pounds from the NH calculator', () => {
  const net = 45000 + 10000;
  const gross = Math.round(priceNhf(net, 3).gross);
  const walk = frontRunnerWalk({ redemptions: 45000, pocket: 10000, mainNet: 200000, frGross: priceNhf(net, 3).gross });
  assert.equal(walk.net, net);
  assert.equal(walk.gross, gross);
  assert.equal(walk.premium, walk.gross - walk.net);
  assert.equal(walk.extra, walk.mainNet - walk.gross);
  assert.equal(walk.total, walk.pocket + walk.extra);
  assert.equal(walk.total, walk.mainNet - walk.redemptions - walk.premium);
  assert.equal(walk.repaid, walk.gross);
  assert.equal(walk.pocket + (walk.raisedMain - walk.gross), walk.original);
  assert.equal(Number.isInteger(walk.gross), true);
  assert.equal(walk.gross, 70974);
  const withCosts = reconcileFrontRunner({
    pocket: 10000, redemptions: 45000, mainNet: 200000, frGross: gross, legal: 2000, contingency: 5000,
  });
  assert.equal(withCosts.frNet, 55000);
  assert.equal(withCosts.repaid, withCosts.frGross + 2000 + 5000);
  assert.equal(withCosts.balance, withCosts.mainNet - withCosts.repaid);
  assert.equal(withCosts.raisedMain - withCosts.repaid, withCosts.original);
  assert.equal(withCosts.pocket, withCosts.frNet - withCosts.redemptions);
  const pending = frontRunnerWalk({ redemptions: 45000, pocket: 10000, mainNet: 200000 });
  assert.equal(pending.gross, null);
  assert.equal(pending.premium, null);
});

test('Front Runner pocket is added on top of redemptions and is not a standalone loan', () => {
  const picture = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: 10000,
    redemptions: 45000, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(picture.cashToBorrower, 10000);
  assert.equal(picture.frontRunnerTotal, 55000);
  const saved = validate({
    front_runner: 'Yes', front_runner_amount: 10000, front_runner_redemptions: 45000,
    loan_amount: 200000, property_value: 400000, first_charge_balance: 100000,
  }, false, false);
  assert.equal(saved.clean.front_runner_cash_to_borrower, 10000);
  assert.equal(saved.clean.front_runner_total, 55000);
  const alone = validate({
    front_runner: 'Yes', front_runner_amount: 26000, loan_amount: 26000,
    property_value: 400000, first_charge_balance: 0,
  }, false, false);
  assert.equal(alone.clean.front_runner_total, undefined);
  assert.equal(alone.clean.front_runner_cash_to_borrower, undefined);
  assert.equal(alone.clean.loan_amount, undefined);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /autocomplete="new-password"/);
  assert.match(page, /posfin_sec_line/);
  assert.doesNotMatch(page, /Net loan:|Gross loan:/);
});
