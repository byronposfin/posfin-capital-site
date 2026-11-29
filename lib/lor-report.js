// Lending Options Report. The existing lender-copy generator (lib/el-lor-templates.js)
// asks a lender for terms, so it is not the borrower document. This report reuses the
// pounds formatter and the version discipline: new inputs insert vN+1 and never overwrite.
import crypto from 'node:crypto';
import { jsPDF } from 'jspdf';
import { formatPounds } from './el-lor-check.js';
import { FRONT_RUNNER_STATUS, REPAYMENT_GUIDE, loanScenarios, reconcileFrontRunner } from './ff-front-runner.js';
import { priceNhf } from './ff-frontrunner-pricing.js';
import { storedScorecardTitle } from './ff-product-label.js';
import { CREDENTIALS_URL } from './ff-trust.js';

export const BORROWER_TITLE = 'Lending Options Report';
export const INTERNAL_NAME = 'Loan Offer Report';
export const INDICATIVE_LINE = 'Indicative only. This is not an offer of finance or a mortgage offer';
export const BROKER_LINE = 'Posfin Capital Limited is a credit broker, not a lender.';
export const WARNING_LINE = 'YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.';
export const NAME_FLAG = {
  id: 'internal_name_signoff',
  needs_byron_signoff: true,
  internal_name: INTERNAL_NAME,
  borrower_facing_title: BORROWER_TITLE,
  detail: 'Byron calls this a Loan Offer Report. Borrower-facing text uses Lending Options Report until he signs that name off.',
};

const BANNED = [
  { id: 'fca_authorised', pattern: /fca authorised/i },
  { id: 'authorised_regulated', pattern: /authorised and regulated/i },
  { id: 'interest_rate', pattern: /interest rate|\bapr\b|%\s*p\.?a\b/i },
  { id: 'short_term', pattern: /\b(?:[1-9]|[1-8]\d|90)\s+days\b|\b(?:[1-3])\s+months\b/i },
  { id: 'internal_name', pattern: /loan offer report/i },
];

export function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

export function lorStoragePath(leadId, versionNo, inputHash) {
  const hash = String(inputHash || '').replace(/[^a-f0-9]/gi, '').slice(0, 16);
  return `${leadId}/v${versionNo}-${hash}.pdf`;
}

export function sha256(value) {
  const hash = crypto.createHash('sha256');
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) hash.update(value);
  else hash.update(typeof value === 'string' ? value : JSON.stringify(stable(value)));
  return hash.digest('hex');
}

export function diffSnapshots(previous, next) {
  if (!previous) return [{ field: 'version', from: null, to: 1 }];
  const fields = [
    'address', 'postcode', 'floor_area_sqft', 'floor_area_source', 'floor_area_flag',
    'bedrooms', 'bathrooms', 'square_footage', 'loan_amount', 'purpose', 'product_label', 'scorecard_title', 'property_value',
    'property_tenure', 'lease_years_remaining', 'first_charge_status', 'second_charge_lender',
    'charges_redemptions', 'legal_allowance', 'contingency', 'front_runner', 'solicitor_choice',
    'form_stage', 'form_step', 'avm_label', 'avm_estimate', 'comp_count',
  ];
  const changes = [];
  for (const field of fields) {
    const from = previous[field] ?? null;
    const to = next[field] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ field, from, to });
  }
  return changes;
}

function money(value) {
  return Number.isFinite(Number(value)) ? formatPounds(value) : '';
}

export function checkLorText(text) {
  const body = String(text || '').split(FRONT_RUNNER_STATUS).join('');
  const failures = [];
  if (!body.includes(INDICATIVE_LINE)) failures.push('indicative_line');
  if (!body.includes(BROKER_LINE)) failures.push('broker_line');
  if (!body.includes(WARNING_LINE)) failures.push('warning_line');
  if (!body.includes(BORROWER_TITLE)) failures.push('title');
  for (const rule of BANNED) if (rule.pattern.test(body)) failures.push(rule.id);
  return { ok: failures.length === 0, failures };
}

export function buildLorModel({ snapshot, versionNo, diff, reference, createdAt }) {
  const blocks = [];
  const add = (text, size = 10, style = 'normal') => blocks.push({ text: String(text), size, style });
  add(BORROWER_TITLE, 16, 'bold');
  add(snapshot.scorecard_title || storedScorecardTitle(snapshot), 13, 'bold');
  add(`Version ${versionNo}`, 11, 'bold');
  add(`Reference ${reference || 'Draft'}`);
  add(`Prepared ${createdAt}`);
  add(INDICATIVE_LINE, 11, 'bold');
  add(BROKER_LINE);
  add(WARNING_LINE, 10, 'bold');
  add('Security', 13, 'bold');
  add([snapshot.address, snapshot.postcode].filter(Boolean).join(', ') || 'Address not yet complete');
  const propertyBits = [
    snapshot.asset_type || snapshot.property_type,
    snapshot.residential_type,
    snapshot.bedrooms != null ? `${snapshot.bedrooms} bedrooms` : '',
    snapshot.bathrooms != null ? `${snapshot.bathrooms} bathrooms` : '',
    snapshot.reception_rooms != null ? `${snapshot.reception_rooms} reception rooms` : '',
    snapshot.garden ? `Garden: ${snapshot.garden}` : '',
    snapshot.parking ? `Parking: ${snapshot.parking}` : '',
    snapshot.property_tenure ? `Tenure: ${snapshot.property_tenure}` : '',
    Number.isFinite(Number(snapshot.lease_years_remaining)) ? `Years remaining on the lease: ${snapshot.lease_years_remaining}` : '',
    snapshot.first_charge_status ? `First charge status: ${snapshot.first_charge_status}` : '',
    snapshot.second_charge_lender ? `Second charge lender: ${snapshot.second_charge_lender}` : '',
  ].filter(Boolean);
  if (propertyBits.length) add(propertyBits.join('. '));
  add('Floor area', 13, 'bold');
  if (snapshot.floor_area_sqft) {
    const source = snapshot.floor_area_source === 'epc' ? 'EPC certificate' : 'Figure entered on the fact find';
    add(`${Math.round(snapshot.floor_area_sqft)} sq ft. Source: ${source}.`);
  } else add('Floor area was not entered and no EPC floor area matched.');
  if (snapshot.floor_area_flag) add(snapshot.floor_area_flag, 10, 'bold');
  add('Value', 13, 'bold');
  if (snapshot.avm_kind === 'provider' && snapshot.avm_estimate) {
    const range = snapshot.avm_low && snapshot.avm_high ? ` Range ${money(snapshot.avm_low)} to ${money(snapshot.avm_high)}.` : '';
    add(`${snapshot.avm_label}: ${money(snapshot.avm_estimate)}.${range}`);
  }
  if (snapshot.indicative_estimate) {
    add(`indicative, not an AVM: ${money(snapshot.indicative_estimate)} (${snapshot.indicative_price_per_sqft} per sq ft × ${snapshot.indicative_subject_sqft} sq ft, ${snapshot.indicative_sample} comparables).`);
  } else if (snapshot.avm_kind !== 'provider') {
    add('No indicative figure could be calculated. Comparable sold prices did not include a floor area, or the subject floor area is unknown.');
  }
  if (snapshot.avm_gap) add(snapshot.avm_gap);
  if (snapshot.property_value) add(`Borrower-declared property value: ${money(snapshot.property_value)}.`);
  add('Sold comparables', 13, 'bold');
  add('Sold prices are HM Land Registry Price Paid Data. Floor area, where shown, is joined from an EPC certificate. These figures are not copied from Zoopla or Rightmove.');
  const comps = Array.isArray(snapshot.comps) ? snapshot.comps : [];
  if (!comps.length) add('No sold comparable matched this address closely enough.');
  comps.forEach((comp, index) => {
    add(`${index + 1}. ${comp.address || 'Address not recorded'}`);
    add(comp.description || '');
    add(`Source: ${comp.source || 'HM Land Registry Price Paid'}.`);
  });
  add('Broker search links', 13, 'bold');
  add(snapshot.portal_note || '');
  if (snapshot.zoopla_sold_search) add(`Zoopla sold-price search: ${snapshot.zoopla_sold_search}`);
  if (snapshot.zoopla_street_search) add(`Zoopla street search: ${snapshot.zoopla_street_search}`);
  if (snapshot.rightmove_sold_search) add(`Rightmove sold-price search: ${snapshot.rightmove_sold_search}`);
  add('Loan request entered so far', 13, 'bold');
  add('These are the figures the borrower has typed. They are not terms.');
  const loan = [
    ['Amount requested', money(snapshot.loan_amount)],
    ['What that amount means', snapshot.loan_basis],
    ['Purpose', snapshot.purpose_headline || snapshot.purpose],
    ['Purpose, in their words', snapshot.purpose_detail],
    ['Why it matters', snapshot.purpose_care],
    ['What is difficult', snapshot.purpose_pain],
    ['Funds needed', snapshot.timescale],
    ['Charge position', snapshot.charge_position],
    ['Exit described by the borrower', snapshot.exit_headline || snapshot.exit_plan],
    ['Exit, in their words', snapshot.exit_detail],
    ['Charges and redemptions', snapshot.charges_redemptions],
    ['Legal allowance entered', snapshot.legal_allowance],
    ['Contingency entered', snapshot.contingency],
    ['Solicitor choice', snapshot.solicitor_choice],
    ['Front Runner', snapshot.front_runner],
  ].filter((row) => row[1]);
  if (!loan.length) add('Loan details have not been entered yet.');
  for (const [label, value] of loan) add(`${label}: ${value}`);
  add('Main loan only (no Front Runner)', 12, 'bold');
  add(snapshot.scenario_main_amount || `Amount you requested: ${money(snapshot.loan_amount) || 'To confirm'}`);
  add('With Front Runner', 12, 'bold');
  add(snapshot.scenario_raised || 'Raised main loan: To confirm');
  add(snapshot.scenario_front_runner || 'Front Runner: To confirm');
  if (snapshot.scenario_repaid) {
    add(snapshot.scenario_repaid);
    add(REPAYMENT_GUIDE);
  }
  add(snapshot.scenario_redemptions || 'Redemptions: To confirm');
  add(snapshot.scenario_pocket || 'In your pocket: To confirm');
  if (snapshot.scenario_left) add(snapshot.scenario_left);
  if (snapshot.scenario_total) add(snapshot.scenario_total);
  if (snapshot.scenario_cost) add(snapshot.scenario_cost);
  if (snapshot.scenario_same) add(snapshot.scenario_same);
  if (snapshot.front_runner) {
    add('Front Runner figures are held for staff. They are not an offer and they are not shown here.');
    add(FRONT_RUNNER_STATUS);
  }
  add(`Fact find ${snapshot.form_stage === 'submitted' ? 'submitted' : 'still in progress'}${snapshot.form_step ? `, step ${snapshot.form_step}` : ''}.`);
  if (Array.isArray(diff) && diff.length) {
    add('What changed in this version', 13, 'bold');
    for (const change of diff) add(`${change.field}: ${change.from ?? 'blank'} → ${change.to ?? 'blank'}`);
  }
  add(INDICATIVE_LINE, 11, 'bold');
  add(BROKER_LINE);
  add(WARNING_LINE, 10, 'bold');
  add('Posfin Capital Limited, 96 Kensington High Street, London W8 4SG.');
  add(`Credentials: ${CREDENTIALS_URL}`);
  const text = blocks.map((block) => block.text).join('\n');
  return { title: BORROWER_TITLE, versionNo, blocks, text, compliance: checkLorText(text) };
}

export function renderLorPdf(model) {
  if (!model?.compliance?.ok) {
    const error = new Error('lor_compliance');
    error.failures = model?.compliance?.failures || ['missing'];
    throw error;
  }
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: false });
  let y = 16;
  for (const block of model.blocks) {
    doc.setFont('helvetica', block.style === 'bold' ? 'bold' : 'normal');
    doc.setFontSize(block.size || 10);
    const lines = doc.splitTextToSize(block.text, 180);
    for (const line of lines) {
      if (y > 282) {
        doc.addPage();
        y = 16;
      }
      doc.text(line, 15, y);
      y += (block.size || 10) * 0.42 + 1.4;
    }
    y += 1.2;
  }
  return Buffer.from(doc.output('arraybuffer'));
}

function chargesLine(answers) {
  const parts = [
    answers.redemption_structure || '',
    answers.second_charges ? `Second charge: ${answers.second_charges}` : '',
    answers.first_charge_balance ? `First-charge balance entered: ${answers.first_charge_balance}` : '',
    answers.second_charge_balance ? `Second-charge balance entered: ${answers.second_charge_balance}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join('. ') : null;
}

export function lorSnapshot({ lead, subject, avm, comps, portals }) {
  const answers = lead?.answers || {};
  const indicative = avm?.indicative || (avm?.kind === 'indicative' ? avm : null);
  return {
    address: subject.address || '',
    postcode: subject.postcode || '',
    asset_type: subject.asset_type || null,
    property_type: subject.property_type || null,
    residential_type: subject.residential_type || null,
    bedrooms: subject.bedrooms,
    bathrooms: subject.bathrooms,
    reception_rooms: subject.reception_rooms ?? null,
    garden: subject.garden || null,
    parking: subject.parking || null,
    square_footage: subject.square_footage ?? null,
    floor_area_sqft: subject.floor_area_sqft,
    floor_area_source: subject.floor_area_source,
    floor_area_flag: subject.floor_area_flag,
    loan_amount: numberOrNull(answers.loan_amount),
    loan_basis: answers.loan_basis || null,
    purpose: answers.purpose || null,
    product_label: answers.raw_answers?.product_label || null,
    scorecard_title: storedScorecardTitle(answers),
    purpose_headline: answers.purpose_headline || answers.raw_answers?.purpose_headline || null,
    purpose_detail: answers.purpose_detail || answers.raw_answers?.purpose_detail || null,
    purpose_care: answers.purpose_care || answers.raw_answers?.purpose_care || null,
    purpose_pain: answers.purpose_pain || answers.raw_answers?.purpose_pain || null,
    exit_headline: answers.exit_headline || answers.raw_answers?.exit_headline || null,
    exit_detail: answers.exit_detail || answers.raw_answers?.exit_detail || null,
    timescale: answers.timescale || null,
    charge_position: answers.charge_position || null,
    exit_plan: answers.exit_plan || null,
    property_value: numberOrNull(answers.property_value),
    property_tenure: answers.property_tenure || null,
    lease_years_remaining: numberOrNull(answers.lease_years_remaining),
    first_charge_status: answers.first_charge_status || answers.property_first_charge_status || null,
    second_charge_lender: answers.second_charge_lender || answers.property_second_charge_lender || answers.second_charge_provider || null,
    charges_redemptions: chargesLine(answers),
    legal_allowance: answers.legal_allowance || answers.legal_buffer || null,
    contingency: answers.contingency || answers.contingency_buffer || null,
    front_runner: answers.front_runner || null,
    solicitor_choice: answers.panel_solicitor_opt_in || answers.solicitor_option || null,
    internal_front_runner: {
      amount: numberOrNull(answers.front_runner_amount),
      gross: numberOrNull(answers.front_runner_gross),
      redemptions: numberOrNull(answers.front_runner_redemptions),
      ltv: numberOrNull(answers.front_runner_ltv),
    },
    form_stage: lead?.form_stage || 'partial',
    form_step: lead?.form_step || null,
    avm_kind: avm?.kind || null,
    avm_label: avm?.label || null,
    avm_estimate: avm?.kind === 'provider' ? avm.estimate : null,
    avm_low: avm?.low ?? null,
    avm_high: avm?.high ?? null,
    avm_gap: avm?.gap || null,
    indicative_estimate: indicative?.estimate ?? null,
    indicative_price_per_sqft: indicative?.price_per_sqft ?? null,
    indicative_subject_sqft: indicative?.subject_sqft ?? null,
    indicative_sample: indicative?.sample ?? null,
    comp_count: Array.isArray(comps) ? comps.length : 0,
    comps: Array.isArray(comps) ? comps : [],
    portal_note: portals?.note || null,
    zoopla_sold_search: portals?.zoopla_sold_search || null,
    zoopla_street_search: portals?.zoopla_street_search || null,
    rightmove_sold_search: portals?.rightmove_sold_search || null,
    ...scenarioSnapshot(answers),
  };
}

function scenarioSnapshot(answers) {
  const preview = loanScenarios(answers, null);
  const net = preview.withFrontRunner.frontRunner;
  let gross = null;
  if (Number.isFinite(net)) {
    const priced = priceNhf(net);
    if (priced && Number.isFinite(priced.gross)) gross = Math.round(priced.gross);
  }
  const scenarios = loanScenarios(answers, gross);
  const show = (n) => (Number.isFinite(n) ? formatPounds(n) : 'To confirm');
  const paid = scenarios.withFrontRunner.frontRunner;
  const sums = Number.isFinite(scenarios.mainOnly.amount) && Number.isFinite(paid) && Number.isFinite(gross)
    ? reconcileFrontRunner({
      pocket: scenarios.withFrontRunner.pocket ?? 0,
      redemptions: scenarios.withFrontRunner.redemptions ?? 0,
      mainNet: scenarios.mainOnly.amount,
      frGross: gross,
    })
    : null;
  return {
    scenario_main_amount: `Amount you requested: ${show(scenarios.mainOnly.amount)}`,
    scenario_raised: `Raised main loan: ${show(scenarios.withFrontRunner.raised)}`,
    scenario_front_runner: `Front Runner: ${show(scenarios.withFrontRunner.frontRunner)}`,
    scenario_repaid: Number.isFinite(gross) ? `Front Runner repaid: ${formatPounds(gross)}*` : null,
    scenario_redemptions: `Redemptions: ${show(scenarios.withFrontRunner.redemptions)}`,
    scenario_pocket: `In your pocket: ${show(scenarios.withFrontRunner.pocket)}`,
    scenario_left: sums ? `Left after the Front Runner is repaid: ${show(sums.left)}` : null,
    scenario_total: sums ? `Total you receive: ${show(sums.totalReceived)}` : null,
    scenario_cost: sums ? `Cost of Front Runner: ${show(sums.cost)}*` : null,
    scenario_same: Number.isFinite(scenarios.mainOnly.amount) ? `Both routes leave you with the same ${show(scenarios.mainOnly.amount)}; the Front Runner route adds speed.` : null,
  };
}

function numberOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
