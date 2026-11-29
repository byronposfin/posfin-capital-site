import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../lib/ff-schema.js';
import { normaliseUkMobile } from '../lib/ff-uk.js';
import { PINNED_SECOND_CHARGES, canonicalSecondChargeName, lenderGroups, lenderNames, loanAmountProblem, loanAmountSteps } from '../lib/ff-choices.js';
import { frontRunnerWalk, illustrate, illustrateFromAnswers, reconcileFrontRunner } from '../lib/ff-front-runner.js';
import { priceNhf } from '../lib/ff-frontrunner-pricing.js';
import { redemptionBreakdown } from '../lib/ff-finance.js';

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

test('second-charge lender options have no duplicates and save HMRC as HMRC charge', () => {
  assert.deepEqual(PINNED_SECOND_CHARGES, ['HMRC charge', 'Council tax (borough council)']);
  const names = lenderNames(true);
  const keys = names.map((name) => name.toLowerCase().replace(/\s+/g, ' ').trim());
  assert.equal(new Set(keys).size, keys.length);
  for (const left of keys) {
    for (const right of keys) {
      if (left === right) continue;
      assert.equal(right.startsWith(left + ' ') || right.startsWith(left + '('), false, `${left} duplicates ${right}`);
    }
  }
  assert.equal(names.includes('HMRC'), false);
  assert.equal(names.includes('HMRC charge'), true);
  assert.equal(names.filter((name) => /council tax|local authority/i.test(name)).join('|'), 'Council tax (borough council)');
  assert.equal(canonicalSecondChargeName('HMRC'), 'HMRC charge');
  assert.equal(canonicalSecondChargeName('  hmrc '), 'HMRC charge');
  assert.equal(canonicalSecondChargeName('Council tax'), 'Council tax (borough council)');
  assert.equal(canonicalSecondChargeName('Local authority charge'), 'Council tax (borough council)');
  const saved = validate({ second_charges: 'Yes', second_charge_lender: 'HMRC', second_charge_balance: 1000 }, false, false);
  assert.equal(saved.clean.second_charge_lender, 'HMRC charge');
  assert.equal(saved.clean.second_charge_provider, 'HMRC charge');
  const groups = lenderGroups(true);
  assert.deepEqual(groups[0][1], ['HMRC charge', 'Council tax (borough council)']);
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
    security_postcode: 'SW6 5AA',
    home_same_as_security: 'Yes', rental_status: 'Let', ast_available: 'No',
    property_first_charge_status: 'Mortgage expired', first_charge_expiry_month: '2024-06',
    property_second_charge_lender: 'Barclays', second_charge_lender: 'HMRC charge', second_charges: 'Yes', second_charge_balance: 1000,
    first_charge_status: 'In arrears',
  }, false, false);
  assert.equal(home.clean.home_address, '53, CHESILTON ROAD, LONDON, SW6 5AA');
  assert.equal(home.clean.home_postcode, 'SW6 5AA');
  assert.equal(home.clean.property_style, 'Detached');
  assert.equal(home.clean.includes_farmland, 'No');
  const chosen = validate({ asset_type: 'Residential', property_style: 'Terraced', includes_farmland: 'Yes' }, false, false);
  assert.equal(chosen.clean.property_style, 'Terraced');
  assert.equal(chosen.clean.includes_farmland, 'Yes');
  const farmYes = validate({
    asset_type: 'Residential', includes_farmland: 'Yes',
    farm_working: 'Yes', farm_business_on_site: 'No', farm_residential_floor_area: 'Less than 40%',
    farm_operation: 'Working farm',
  }, false, false);
  assert.equal(farmYes.clean.farm_working, 'Yes');
  assert.equal(farmYes.clean.farm_business_on_site, 'No');
  assert.equal(farmYes.clean.farm_residential_floor_area, 'Less than 40%');
  assert.equal(farmYes.clean.farm_operation, undefined);
  const farmNo = validate({
    asset_type: 'Residential', includes_farmland: 'No',
    farm_working: 'Yes', farm_business_on_site: 'Yes', farm_residential_floor_area: '40% or more',
  }, true, false);
  assert.equal(farmNo.clean.farm_working, undefined);
  assert.equal(farmNo.clean.farm_business_on_site, undefined);
  assert.equal(farmNo.clean.farm_residential_floor_area, undefined);
  assert.equal(farmNo.errors.farm_working, undefined);
  const farmMissing = validate({ asset_type: 'Residential', includes_farmland: 'Yes' }, true, false);
  assert.equal(farmMissing.errors.farm_working, 'Required');
  assert.equal(farmMissing.errors.farm_business_on_site, 'Required');
  assert.equal(farmMissing.errors.farm_residential_floor_area, 'Required');
  const commercial = validate({ asset_type: 'Office' }, false, false);
  assert.equal(commercial.clean.property_style, undefined);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /property_style"\?"Detached"/);
  assert.match(page, /includes_farmland"\?"No"/);
  const routing = readFileSync(new URL('../lib/ff-routing.js', import.meta.url), 'utf8');
  assert.match(routing, /farm_working/);
  assert.match(routing, /farm_business_on_site/);
  assert.match(routing, /farm_residential_floor_area/);
  assert.match(routing, /Is this a working farm\?/);
  assert.match(routing, /Does any business operate at the property\?/);
  assert.match(routing, /building's floor area is residential/);
  assert.doesNotMatch(page, /type="month"/);
  assert.match(page, /id="first_charge_expiry_month_month"/);
  assert.match(page, /id="first_charge_expiry_month_year"/);
  const propertyBlock = page.slice(page.indexOf('The property'), page.indexOf('The loan'));
  assert.match(propertyBlock, /security_postcode/);
  assert.match(propertyBlock, /security_address/);
  assert.doesNotMatch(page.slice(page.indexOf('The loan')), /"security_postcode"/);
  const sale = validate({ exit_plan: 'Sale of another property', exit_sale_address: '1 Other Road' }, false, false);
  assert.equal(sale.clean.exit_sale_address_pending, true);
  assert.equal(sale.clean.exit_sale_address, undefined);
  assert.equal(validate({ exit_plan: 'Sale of the security property (preferred)' }, false, false).clean.exit_sale_address_pending, undefined);
  assert.match(page, /id="exitSaleLater"/);
  assert.match(page, /data-step-back>← Back/);
  assert.match(page, /popstate/);
  assert.match(page, /function goBack/);
  assert.match(page, /\["charge_position","Charge position \*",\{full:1\}\]/);
  assert.match(page, /syncBranches\(\); updateFinancialReview\(\)/);
  assert.match(page, /do not need to enter it on this form/);
  assert.doesNotMatch(page, /exit_sale_address"/);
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
  assert.match(page, /£100 to £250 on account to open the file is typical, with the balance paid from the loan proceeds upon successful completion\. Solicitor fees typically start from around £1,500\. Our main panel firm for most deals is Ackroyds\./);
  assert.doesNotMatch(page, /Lark/);
  assert.doesNotMatch(page, /<p class="why">Solicitor fees typically start from around £1,500\.<\/p>/);
  assert.match(page, /autocomplete="new-password"/);
  assert.match(page, /posfin_sec_line/);
  assert.doesNotMatch(page, /Net loan:|Gross loan:/);
});

test('Front Runner redemptions are itemised from the charges and add up to the net', () => {
  const answers = {
    charge_position: 'Second charge — current mortgage stays in place',
    first_charge_balance: 300000,
    first_charge_status: 'In arrears',
    arrears: 'Yes',
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: 'Balance includes arrears',
    second_charges: 'Yes',
    second_charge_balance: 40000,
    second_charge_lender: 'HMRC charge',
    loan_amount: 200000,
    property_value: 400000,
    legal_buffer: 0,
    contingency_buffer: 0,
    redemption_structure: 'Add on top of requested amount',
  };
  const breakdown = redemptionBreakdown(answers);
  const pocket = 20000;
  assert.equal(breakdown.total, 45000);
  assert.equal(breakdown.items.reduce((sum, item) => sum + item.amount, 0), breakdown.total);
  assert.deepEqual(breakdown.items.map((item) => [item.label, item.amount]), [
    ['Second charge (HMRC charge)', 40000],
    ['mortgage arrears', 5000],
  ]);
  const picture = illustrate({
    propertyValue: 400000, firstCharge: 100000, frontRunnerNet: pocket,
    redemptions: breakdown.total, netAsk: 200000, legalAllowance: 0, contingency: 0,
  });
  assert.equal(picture.frontRunnerTotal, breakdown.total + pocket);
  assert.equal(picture.frontRunnerTotal, 65000);
  const gross = Math.round(priceNhf(65000, 3).gross);
  const cost = gross - 65000;
  const balance = 200000 - gross;
  assert.equal(cost, gross - picture.frontRunnerTotal);
  assert.equal(balance, 200000 - gross);
  assert.equal(45000 + pocket, picture.frontRunnerTotal);
  const shown = reconcileFrontRunner({ pocket, redemptions: 45000, mainNet: 200000, frGross: priceNhf(65000, 3).gross });
  assert.equal(shown.completionBalance, shown.mainNet - shown.frGross);
  assert.equal(shown.cost, shown.frGross - shown.frNet);
  assert.doesNotMatch(`${cost} ${balance}`, /%/);
  const worked = reconcileFrontRunner({ pocket: 20000, redemptions: 45000, mainNet: 200000, frGross: 85000, legal: 2000, contingency: 5000 });
  assert.equal(worked.frNet, 65000);
  assert.equal(worked.completionBalance, 115000);
  assert.equal(worked.totalReceived, 180000);
  assert.equal(worked.boostedMain, 227000);
  assert.equal(worked.original + worked.cost + worked.legal + worked.contingency, 227000);
  const diagram = readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8');
  const form = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(diagram, /Paid out in three to five days\./);
  assert.match(diagram, /id="frBoostYes"/);
  assert.match(diagram, /id="frContingencyQ"/);
  assert.match(diagram, /Raised main loan/);
  assert.match(form, /contingencyQuestionLine/);
  const carried = illustrateFromAnswers({ legal_buffer: '0', contingency_buffer: '5000', legal_allowance: 2000, contingency: 0, loan_amount: 200000, property_value: 400000 });
  assert.equal(carried.picture.legal, 0);
  assert.equal(carried.picture.contingency, 5000);
});
