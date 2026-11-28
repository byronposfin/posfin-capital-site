// Front Runner illustration shown to the applicant. Pound amounts only.
// The Notting Hill Finance formula stays in ff-frontrunner-pricing.js and is not imported here.
import { calculate, money } from "./ff-finance.js";

export const SLIDER_MIN = 10000;
export const SLIDER_STEP = 1000;
export const DEFAULT_LEGAL_ALLOWANCE = 2000;
export const DEFAULT_CONTINGENCY = 5000;
// Typical slider landings. They are not fixed choices.
export const TYPICAL_FRONT_RUNNER_AMOUNTS = [26000, 50000, 60000, 75000];

export const SOLICITOR_OPTIONS = ["Panel solicitor", "Borrower's own solicitor"];
export const LEGACY_SOLICITOR = { "Panel solicitor (more historic)": "Panel solicitor" };

export const DISCUSSED_WITH_OPTIONS = ["Byron Hill", "Chris"];
export const FRONT_RUNNER_CHOICE = ["Yes", "No"];

/** PENDING_BYRON_COMPLIANCE_SIGNOFF — wording is not signed off. */
export const BUSINESS_USE_INFO = "Front Runner is for business use: the majority of the Front Runner loan must be used for business purposes.";
/** PENDING_BYRON_COMPLIANCE_SIGNOFF — wording is not signed off. */
export const BUSINESS_USE_CHECKBOX = "I confirm that the majority of the Front Runner loan is for business use. This is my own declaration.";

export const REDEMPTION_RULE = "Front Runner always requires any mandatory redemptions to be cleared first.";
export const ELIGIBILITY_LINE = "You may qualify for up to 50% LTV based on your equity";
export const UNAVAILABLE_LINE = "Over 50% LTV: Front Runner not available on these figures.";
export const INDICATIVE_LINE = "Indicative illustration only. Not an offer. Subject to status, valuation and lender criteria.";
export const INTRO_POPUP = {
  title: "You may qualify for a Front Runner product",
  body: "Based on your answers, you may qualify for our Front Runner product. Front Runner is available up to 50% loan-to-value (LTV). Subject to status, valuation and lender criteria.",
  button: "Continue",
};
export const LENDER_CONFIRMATION = "Indicative only. All figures and details must be confirmed by the lender.";
export const SPEED_POPUP = {
  title: "How fast can Front Runner complete?",
  body: "Typically 3 to 5 working days when everything is clean and there are no redemption delays. Redemptions are now much faster thanks to instant title downloads and our instant redemption chase.",
  caveat: "This is a guide only, not a guarantee. Timing, the amount available and all other details must be confirmed by the lender, and depend on valuation, legal work and the lender's own checks.",
  button: "Continue",
};

export const STAFF_KEYS = ["discussed_with", "internal_note", "front_runner_product"];
export const FRONT_RUNNER_KEYS = [
  "front_runner", "front_runner_amount", "front_runner_ltv", "front_runner_gross", "front_runner_redemptions",
  "legal_allowance", "contingency", "solicitor_option", "declared", "declared_at", ...STAFF_KEYS,
];

const ISO_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

export function pounds(value) {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 100) / 100;
  const pence = Math.round(Math.abs(rounded) * 100) % 100 !== 0;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: pence ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function sliderMax(propertyValue, firstChargeBalance) {
  if (!Number.isFinite(propertyValue) || propertyValue <= 0) return 0;
  if (!Number.isFinite(firstChargeBalance) || firstChargeBalance < 0) return 0;
  const headroom = Math.floor(propertyValue / 2) - firstChargeBalance;
  if (headroom < SLIDER_MIN) return 0;
  return Math.floor(headroom / SLIDER_STEP) * SLIDER_STEP;
}

export function sliderAllows(amount, maximum) {
  return Number.isFinite(amount) && Number.isFinite(maximum)
    && amount >= SLIDER_MIN && amount <= maximum && amount % SLIDER_STEP === 0;
}

export function defaultSlider(maximum) {
  if (!Number.isFinite(maximum) || maximum < SLIDER_MIN) return 0;
  if (maximum >= 50000) return 50000;
  return maximum;
}

export function combinedLtv(propertyValue, firstChargeBalance, amount) {
  if (!Number.isFinite(propertyValue) || propertyValue <= 0) return null;
  if (!Number.isFinite(firstChargeBalance) || firstChargeBalance < 0) return null;
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(((firstChargeBalance + amount) / propertyValue) * 1000) / 10;
}

function wholePounds(value, fallback) {
  const n = typeof value === "number" ? value : money(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function illustrate({ propertyValue, firstCharge, frontRunnerNet, redemptions, netAsk, legalAllowance, contingency }) {
  const maximum = sliderMax(propertyValue, firstCharge);
  const available = maximum >= SLIDER_MIN;
  let amount = Number.isFinite(frontRunnerNet) ? Math.round(frontRunnerNet / SLIDER_STEP) * SLIDER_STEP : null;
  if (!available || !Number.isFinite(amount)) amount = null;
  else {
    if (amount < SLIDER_MIN) amount = SLIDER_MIN;
    if (amount > maximum) amount = maximum;
  }
  const legal = wholePounds(legalAllowance, DEFAULT_LEGAL_ALLOWANCE);
  const contingencyAmount = wholePounds(contingency, DEFAULT_CONTINGENCY);
  const starting = Number.isFinite(amount) && Number.isFinite(redemptions) ? amount + redemptions : null;
  const net = Number.isFinite(netAsk) ? netAsk : null;
  return {
    available,
    maximum,
    amount,
    starting,
    netLoan: net,
    gross: null,
    redemptions: Number.isFinite(redemptions) ? redemptions : null,
    legal,
    contingency: contingencyAmount,
    ltv: Number.isFinite(amount) ? combinedLtv(propertyValue, firstCharge, amount) : null,
    laterNet: Number.isFinite(net) && Number.isFinite(amount) ? net - amount : null,
  };
}

export function illustrateFromAnswers(answers) {
  const a = answers || {};
  const calc = calculate(a);
  const redemptionsKnown = Number.isFinite(calc.mandatory);
  const entered = money(a.front_runner_redemptions);
  const redemptions = redemptionsKnown ? calc.mandatory : (Number.isFinite(entered) ? entered : null);
  const first = Number.isFinite(calc.first) ? calc.first : null;
  const propertyValue = money(a.property_value);
  const netAsk = money(a.loan_amount);
  const requested = money(a.front_runner_amount);
  const picture = illustrate({
    propertyValue: Number.isFinite(propertyValue) ? propertyValue : null,
    firstCharge: first,
    frontRunnerNet: Number.isFinite(requested) ? requested : null,
    redemptions,
    netAsk: Number.isFinite(netAsk) ? netAsk : null,
    legalAllowance: a.legal_allowance,
    contingency: a.contingency,
  });
  return { redemptionsKnown, redemptions, first, picture };
}

export function clientResultLines(picture) {
  if (!picture || !picture.available || !Number.isFinite(picture.gross) || !Number.isFinite(picture.redemptions) || !Number.isFinite(picture.netLoan)) return [];
  return [
    `Net loan: ${pounds(picture.netLoan)}`,
    `Gross loan: ${pounds(picture.gross)}`,
    `Mandatory redemptions total: ${pounds(picture.redemptions)}`,
  ];
}

export function staticClientCopy() {
  return [
    "Front Runner",
    "Yes",
    "No",
    "Please select",
    BUSINESS_USE_INFO,
    BUSINESS_USE_CHECKBOX,
    REDEMPTION_RULE,
    ELIGIBILITY_LINE,
    UNAVAILABLE_LINE,
    INDICATIVE_LINE,
    INTRO_POPUP.title,
    INTRO_POPUP.body,
    INTRO_POPUP.button,
    SPEED_POPUP.title,
    SPEED_POPUP.body,
    SPEED_POPUP.caveat,
    SPEED_POPUP.button,
    LENDER_CONFIRMATION,
    "Legal allowance (£)",
    "Contingency (£)",
    "Solicitor",
    ...SOLICITOR_OPTIONS,
    "Maximum available",
    "Net loan",
    "Gross loan",
    "Mandatory redemptions total",
    "Mandatory redemptions to clear (£)",
    "Front Runner amount",
    "Continue",
  ];
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function options(list) {
  return [`<option value="">Please select</option>`, ...list.map((item) => `<option value="${esc(item)}">${esc(item)}</option>`)].join("");
}

export function staffFieldsVisible(search) {
  return new URLSearchParams(String(search || "")).get("assisted") === "1";
}

export function frontRunnerSectionHtml({ assisted = false } = {}) {
  const staff = assisted ? `<div class="fr-staff" data-fr-staff="1"><div><label class="l" for="discussed_with">Discussed with</label><select id="discussed_with" name="discussed_with">${options(DISCUSSED_WITH_OPTIONS)}</select></div><div><label class="l" for="internal_note">Internal note</label><textarea id="internal_note" name="internal_note" maxlength="500" placeholder="Majority business use covered in discussion"></textarea></div><div><label class="l" for="front_runner_product">Front Runner product name</label><select id="front_runner_product" name="front_runner_product"><option value="">Please select</option></select></div></div>` : "";
  return `<div id="frontRunner" class="fr-block hide"><div class="fr-card"><div class="fr-choice"><label class="l" for="front_runner">Front Runner</label><select id="front_runner" name="front_runner">${options(FRONT_RUNNER_CHOICE)}</select><div class="err" id="e_front_runner"></div></div><div id="frontRunnerYes" class="fr-body hide"><p class="fr-rule">${esc(REDEMPTION_RULE)}</p><p id="frontRunnerUnavailable" class="fr-unavailable hide"></p><div id="frontRunnerOffer"><div id="frontRunnerRedemptionWrap"><label class="l" for="front_runner_redemptions">Mandatory redemptions to clear (£)</label><input type="text" id="front_runner_redemptions" name="front_runner_redemptions" inputmode="numeric" autocomplete="off" maxlength="14"><div class="err" id="e_front_runner_redemptions"></div></div><p id="frontRunnerEligibility" class="fr-eligibility"></p><div id="frontRunnerSliderWrap" class="fr-slider-card"><output id="frontRunnerChosen" for="front_runner_amount"></output><input class="fr-slider" type="range" id="front_runner_amount" name="front_runner_amount" min="${SLIDER_MIN}" max="10000000" step="${SLIDER_STEP}" value="50000" aria-label="Front Runner amount"><p id="frontRunnerMax" class="fr-max"></p></div><div id="frontRunnerResults" class="fr-results" aria-live="polite"></div><p class="fr-note" id="frontRunnerLenderNote">${esc(LENDER_CONFIRMATION)}</p><div class="grid"><div><label class="l" for="legal_allowance">Legal allowance (£)</label><input type="text" id="legal_allowance" name="legal_allowance" inputmode="numeric" autocomplete="off" value="2000"></div><div><label class="l" for="contingency">Contingency (£)</label><input type="text" id="contingency" name="contingency" inputmode="numeric" autocomplete="off" value="5000"></div></div><div><label class="l" for="solicitor_option">Solicitor</label><select id="solicitor_option" name="solicitor_option">${options(SOLICITOR_OPTIONS)}</select></div><p class="why fr-info">${esc(BUSINESS_USE_INFO)}</p><label class="chk fr-declare"><input type="checkbox" id="declared" name="declared"><span>${esc(BUSINESS_USE_CHECKBOX)}</span></label><input type="hidden" id="declared_at" name="declared_at"><p class="why fr-note">${esc(INDICATIVE_LINE)}</p></div>${staff}</div></div></div>`;
}

function modalHtml(id, popup, teal) {
  const caveat = popup.caveat ? `<p id="${id}Caveat" class="fr-caveat">${esc(popup.caveat)}</p>` : "";
  const described = popup.caveat ? `${id}Body ${id}Caveat` : `${id}Body`;
  return `<div class="fr-modal${teal ? " fr-modal-teal" : ""}" id="${id}" hidden><div class="fr-dialog${teal ? " fr-dialog-teal" : ""}" role="dialog" aria-modal="true" aria-labelledby="${id}Title" aria-describedby="${described}"><h2 id="${id}Title">${esc(popup.title)}</h2><p id="${id}Body">${esc(popup.body)}</p>${caveat}<button class="btn btn-primary fr-cta" type="button">${esc(popup.button)}</button></div></div>`;
}

export function introModalHtml() {
  return modalHtml("frontRunnerIntro", INTRO_POPUP, false);
}

export function speedModalHtml() {
  return modalHtml("frontRunnerSpeed", SPEED_POPUP, true);
}

export function applyFrontRunnerSave(clean) {
  if (!clean || typeof clean !== "object") return clean;
  if (clean.front_runner !== "Yes") {
    delete clean.front_runner_amount;
    delete clean.front_runner_ltv;
    delete clean.front_runner_gross;
    delete clean.front_runner_redemptions;
    delete clean.legal_allowance;
    delete clean.contingency;
    delete clean.solicitor_option;
    delete clean.declared;
    delete clean.declared_at;
    return clean;
  }
  const view = illustrateFromAnswers(clean);
  const picture = view.picture;
  if (!picture.available || !Number.isFinite(picture.amount)) {
    delete clean.front_runner_amount;
    delete clean.front_runner_ltv;
    delete clean.front_runner_gross;
  } else {
    clean.front_runner_amount = picture.amount;
    if (Number.isFinite(picture.ltv)) clean.front_runner_ltv = picture.ltv;
    else delete clean.front_runner_ltv;
    if (Number.isFinite(picture.gross)) clean.front_runner_gross = picture.gross;
    else delete clean.front_runner_gross;
  }
  if (Number.isFinite(view.redemptions)) clean.front_runner_redemptions = view.redemptions;
  else delete clean.front_runner_redemptions;
  clean.legal_allowance = picture.legal;
  clean.contingency = picture.contingency;
  if (clean.declared === true) {
    if (!ISO_STAMP.test(String(clean.declared_at || ""))) delete clean.declared_at;
  } else if (clean.declared === false) {
    delete clean.declared_at;
  }
  return clean;
}
