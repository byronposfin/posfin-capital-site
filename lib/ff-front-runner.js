// Front Runner illustration shown to the applicant. Pound amounts only.
// The Notting Hill Finance formula stays in ff-frontrunner-pricing.js and is not imported here.
import { calculate, money, redemptionBreakdown } from "./ff-finance.js";
import { displayAddress } from "./ff-properties.js";
import { loanAmountProblem } from "./ff-choices.js";
import { scorecardTitle } from "./ff-product-label.js";

export const SLIDER_MIN = 10000;
export const SLIDER_STEP = 1000;
// Front Runner total cannot be below this, even when nothing has to be redeemed.
export const FRONT_RUNNER_MIN = 26000;
// In-pocket amount. Front Runner total = redemptions + this.
export const POCKET_MIN = 0;

export function frontRunnerFloor(redemptions) {
  const cleared = Number(redemptions);
  const owed = Number.isFinite(cleared) && cleared > 0 ? Math.round(cleared) : 0;
  return Math.max(owed, FRONT_RUNNER_MIN);
}

export function pocketFloor(redemptions) {
  const cleared = Number(redemptions);
  const owed = Number.isFinite(cleared) && cleared > 0 ? Math.round(cleared) : 0;
  return Math.max(POCKET_MIN, frontRunnerFloor(owed) - owed);
}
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

export const REDEMPTION_RULE = "Front Runner clears your mandatory redemptions first: the second charge and any mortgage arrears. Not the first charge. Clearing the first mortgage is optional.";
export const ELIGIBILITY_LINE = "You may qualify for up to 50% LTV based on your equity";
export const UNAVAILABLE_LINE = "Over 50% LTV: Front Runner not available on these figures.";
export const INDICATIVE_LINE = "Indicative illustration only. Not an offer. Subject to status, valuation and lender criteria.";
export const FRONT_RUNNER_PAYOUT = "Paid out in three to five days.";
export const FRONT_RUNNER_TIMING = "Typically three to five working days when everything is clean and there are no redemption delays. Redemptions are now much faster thanks to instant title downloads and our instant redemption chase.";
export const FRONT_RUNNER_TIMING_REST = "and there are no redemption delays. Redemptions are now much faster thanks to instant title downloads and our instant redemption chase.";
export const FRONT_RUNNER_TIMING_CAVEAT = "This is a guide. Timing, the amount available and all other details must be confirmed by the lender and depend on valuation, legal work, the lender's own checks and how quickly you respond.";
export const FRONT_RUNNER_PAID_NOW = "With a Front Runner you are paid now. While your main loan is being arranged, that main loan then pays the Front Runner down and clears it.";
export const FRONT_RUNNER_ZERO_COSTS = "A Front Runner has zero costs upfront and zero processing costs.";
export const MAIN_LOAN_POSSIBLE_COSTS = "A main loan can have costs. Those can include valuation costs, depending on the loan-to-value, potentially a lender legal undertaking (e.g. £1,560 on a regulated first charge loan), requested as a deposit held on account by your solicitor. It's offset against the solicitor's fees and comes back to you at completion, but it's still needed upfront to progress.";
export const FRONT_RUNNER_COST_NOTE = "*This can also help you to advance, or help provide cash flow towards genuine processing costs if required, such as valuation, legals, nominal legals upfront, and any lender legal undertaking costs, which is typically a £1,500 deposit required on account.";
export const MAIN_LOAN_COMPLETION_LABEL = "Main loan completion";
export const POPUP_BEST = "We'll do our best to place FrontRunner for you and we'll let you know if we can get it.";
export const MAIN_LOAN_PAYS = "Main loan {main} ({main} − {gross} Front Runner repaid = {left}) net pays off the FrontRunner gross of {gross}.";
export const RECEIVE_BREAKDOWN = "{net} Front Runner paid now + {left} left from your {main} main loan after it repays the Front Runner ({gross} gross) = {total}.";
export const BOOST_QUESTION = "Would you like to raise the main loan to cover the Front Runner cost? This way, after the {cost}* Front Runner cost, you still get your original {original}.";
export const BOOST_YES_OPTION = "Main loan becomes {raised}, includes legal allowance, and you still get your {original} after the Front Runner is repaid.";
export const BOOST_YES_OPTION_WITH_CONTINGENCY = "Main loan becomes {raised}, includes legal allowance, and you still get your {original} after the Front Runner is repaid.";
export const BOOST_NO_OPTION = "Main loan stays at {original} and you get {total} after the Front Runner {gross}* is repaid.";
export const COST_NOTE = "The difference between the {net} paid now and the {gross} repaid.";
export const REPAYMENT_GUIDE = "*Guide only. Final figures are confirmed in your lender's offer.";
export const FRONT_RUNNER_FOLLOW_ON = "FrontRunner is recorded as a follow-on to your main loan.";
export const FRONT_RUNNER_STATUS = "Posfin Capital is authorised and regulated as a credit broker. This Front Runner is an unregulated product, so the statutory protections that apply to regulated credit do not apply to it.";
export const FRONT_RUNNER_REPOSSESSION = "Your home may be repossessed if you do not keep up repayments on a mortgage or any other debt secured on it.";
export const CONTINGENCY_QUESTION = "Do you also want the {amount} contingency added?";
export const POCKET_PROMPT = "Tell us how much you would like paid into your account in the next three to five days.";
export const INTRO_POPUP = {
  title: "You may qualify for a Front Runner product",
  highlight: FRONT_RUNNER_PAYOUT,
  body: "Based on your answers, you may qualify for our Front Runner product. Front Runner is available up to 50% loan-to-value (LTV). Subject to status, valuation and lender criteria.",
  button: "Continue",
};
export const LENDER_CONFIRMATION = "Indicative only. All figures and details must be confirmed by the lender.";
export const SPEED_POPUP = {
  title: "How fast can Front Runner complete?",
  body: FRONT_RUNNER_TIMING,
  caveat: FRONT_RUNNER_TIMING_CAVEAT,
  button: "Continue",
};

export const STAFF_KEYS = ["discussed_with", "internal_note", "front_runner_product"];
export const FRONT_RUNNER_KEYS = [
  "front_runner", "front_runner_amount", "front_runner_cash_to_borrower", "front_runner_total",
  "front_runner_ltv", "front_runner_gross", "front_runner_redemptions",
  "legal_allowance", "contingency", "front_runner_add_contingency", "boost_yes", "contingency_yes", "raised_main_loan",
  "solicitor_option", "declared", "declared_at", ...STAFF_KEYS,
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
    && amount >= POCKET_MIN && amount <= maximum && amount % SLIDER_STEP === 0;
}

export function defaultSlider() {
  return POCKET_MIN;
}

export const POCKET_STEP = 5000;

export function pocketCap(headroom, redemptions) {
  const room = Math.max(0, Number(headroom) - Math.max(0, Math.round(Number(redemptions) || 0)));
  return Math.floor(room / POCKET_STEP) * POCKET_STEP;
}

export function frontRunnerAmount(redemptions, pocket) {
  const cleared = Math.max(0, Math.round(Number(redemptions) || 0));
  const chosen = Math.max(0, Math.round(Number(pocket) || 0));
  return Math.max(FRONT_RUNNER_MIN, cleared + chosen);
}

export function frontRunnerOfferLine(redemptions, pocket) {
  const cleared = Math.max(0, Math.round(Number(redemptions) || 0));
  const chosen = Math.max(0, Math.round(Number(pocket) || 0));
  const facility = frontRunnerAmount(cleared, chosen);
  const available = facility - cleared - chosen;
  if (chosen === 0 && cleared === 0) {
    return `Front Runner offer: ${pounds(facility)} now (the minimum). Nothing has been chosen for your pocket yet.`;
  }
  if (chosen === 0 && available > 0) {
    return `Front Runner offer: ${pounds(facility)} now (the minimum), with ${pounds(cleared)} clearing redemptions and ${pounds(available)} available. Nothing has been chosen for your pocket yet.`;
  }
  if (chosen === 0) {
    return `Front Runner offer: ${pounds(facility)} now, with ${pounds(cleared)} clearing redemptions. Nothing has been chosen for your pocket yet.`;
  }
  const parts = [];
  if (cleared > 0) parts.push(`${pounds(cleared)} clearing redemptions`);
  parts.push(`${pounds(chosen)} in your pocket`);
  return `Front Runner offer: ${pounds(facility)} now (${parts.join(" and ")}).`;
}

// Pocket the borrower can take now. Headroom is the 50% LTV room after the first charge.
// The default is the £26,000 floor, then capped so pocket + redemptions stay inside that room.
// A number they already entered wins. There is no £20,000 product default.
export function chosenPocket(current, { chosen = false, floor = 0, max = 0, fallback = 0 } = {}) {
  const value = Number(current);
  const low = Number(floor);
  const high = Number(max);
  if (chosen && Number.isFinite(value) && value >= low && value <= high) return value;
  return fallback;
}

export function solicitorFromPreference(value) {
  const text = String(value || "");
  if (text === "Use the Posfin panel solicitor") return "Panel solicitor";
  if (text === "Use my own solicitor") return "Borrower's own solicitor";
  return "";
}

export function frontRunnerDaysHtml(id = "") {
  const ident = id ? ` id="${id}"` : "";
  return `<p class="fr-days"${ident}><span class="fr-days-kicker">Typically</span><span class="fr-days-line"><span class="fr-days-num" aria-label="3 to 5">3–5</span> working days when everything is clean</span></p>`;
}

export function pocketDefault({ headroom, redemptions, entered } = {}) {
  const floor = pocketFloor(redemptions);
  const cleared = Number.isFinite(Number(redemptions)) && Number(redemptions) > 0 ? Math.round(Number(redemptions)) : 0;
  const room = Number.isFinite(Number(headroom)) ? Math.max(0, Math.round(Number(headroom)) - cleared) : floor;
  const cap = Math.max(floor, room);
  const chosen = typeof entered === "number" ? entered : money(entered);
  const base = Number.isFinite(chosen) ? Math.round(chosen / SLIDER_STEP) * SLIDER_STEP : floor;
  return Math.min(cap, Math.max(floor, base));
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
  const legal = wholePounds(legalAllowance, DEFAULT_LEGAL_ALLOWANCE);
  const contingencyAmount = wholePounds(contingency, DEFAULT_CONTINGENCY);
  const net = Number.isFinite(netAsk) ? netAsk : null;
  // A missing redemption total is unknown, not £0. The £26,000 floor waits until it is known.
  if (!Number.isFinite(redemptions)) {
    return {
      available: false,
      maximum,
      amount: null,
      cashToBorrower: null,
      frontRunnerTotal: null,
      starting: null,
      netLoan: net,
      gross: null,
      redemptions: null,
      legal,
      contingency: contingencyAmount,
      ltv: null,
      laterNet: null,
    };
  }
  const cleared = redemptions;
  const owed = Math.max(0, Math.round(cleared));
  const room = Math.max(0, maximum - owed);
  const available = maximum >= Math.max(owed, FRONT_RUNNER_MIN);
  let pocket = Number.isFinite(frontRunnerNet) ? Math.max(0, Math.round(frontRunnerNet / SLIDER_STEP) * SLIDER_STEP) : 0;
  if (!available) pocket = null;
  else if (pocket > room) pocket = Math.floor(room / SLIDER_STEP) * SLIDER_STEP;
  const total = Number.isFinite(pocket) ? frontRunnerAmount(owed, pocket) : null;
  const starting = total;
  return {
    available,
    maximum,
    amount: pocket,
    cashToBorrower: pocket,
    frontRunnerTotal: total,
    starting,
    netLoan: net,
    gross: null,
    redemptions: cleared,
    legal,
    contingency: contingencyAmount,
    ltv: Number.isFinite(pocket) ? combinedLtv(propertyValue, firstCharge, pocket) : null,
    laterNet: Number.isFinite(net) && Number.isFinite(pocket) ? net - pocket : null,
  };
}

export const URGENT_TIMESCALES = new Set(["As soon as possible", "Within 2 weeks"]);
const PAYMENT_CLEAR = new Set(["Up to date", "No mortgage"]);
const PAYMENT_ARREARS = new Set(["In arrears", "Enforcement, receivers or repossession action"]);
export const FRONT_RUNNER_TEASER_STEPS = ["The loan", "Existing borrowing"];
export const FRONT_RUNNER_TEASER = "Subject to your equity, there may be an option for a faster payout while your main loan is arranged. We call it the Front Runner. We'll show the figures once we know about any arrears and second charges.";

function answeredPounds(value) {
  const n = money(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

// One Front Runner redemption total: arrears plus the second charge. The first charge is never included.
// The total stays unknown until the payment status, any arrears amount, and the second-charge Yes/No and balance are answered.
// Charge position, including "Not sure", does not change the total.
export function redemptionReadiness(answers) {
  const a = answers || {};
  const status = String(a.first_charge_status || "");
  let arrears = null;
  if (PAYMENT_CLEAR.has(status)) arrears = 0;
  else if (PAYMENT_ARREARS.has(status)) arrears = answeredPounds(a.first_charge_arrears_amount);
  let second = null;
  if (a.second_charges === "No") second = 0;
  else if (a.second_charges === "Yes") second = answeredPounds(a.second_charge_balance);
  const known = arrears !== null && second !== null;
  const total = known ? arrears + second : null;
  return {
    known,
    total,
    arrears: known ? arrears : null,
    second: known ? second : null,
    signature: known ? [status, arrears, a.second_charges, second].join("|") : "",
  };
}

export function declaredRedemptions(answers) {
  return redemptionReadiness(answers).total;
}

export function frontRunnerDue(answers) {
  const ready = redemptionReadiness(answers);
  const urgent = URGENT_TIMESCALES.has(String((answers || {}).timescale || ""));
  const redemptions = ready.total;
  return {
    due: ready.known && ((redemptions > 0) || urgent),
    redemptions,
    known: ready.known,
    urgent,
    signature: ready.signature,
  };
}

export function frontRunnerTeaserVisible(answers, stepTitle) {
  const ready = redemptionReadiness(answers);
  const urgent = URGENT_TIMESCALES.has(String((answers || {}).timescale || ""));
  return !ready.known && urgent && FRONT_RUNNER_TEASER_STEPS.includes(String(stepTitle || ""));
}

// Open the intro when the figures first become available, and again when the redemption answers change.
export function shouldOpenFrontRunnerIntro({ due, signature, openedSignature, commit }) {
  if (!due || !signature) return { open: false, openedSignature: "" };
  const previous = String(openedSignature || "");
  const first = previous === "";
  const changed = previous !== signature;
  const open = first || (changed && !!commit);
  // Returning to a signature already shown this session must still open. The page
  // clears that signature's seen mark before opening.
  return { open, openedSignature: open ? signature : previous, clearSeen: open && changed && !first };
}

export function illustrateFromAnswers(answers) {
  const a = answers || {};
  const calc = calculate(a);
  const ready = redemptionReadiness(a);
  const redemptionsKnown = ready.known;
  const redemptions = ready.total;
  const first = Number.isFinite(calc.first) ? calc.first : null;
  const propertyValue = money(a.property_value);
  const netAsk = money(a.loan_amount);
  const requested = money(a.front_runner_cash_to_borrower ?? a.front_runner_amount);
  const picture = illustrate({
    propertyValue: Number.isFinite(propertyValue) ? propertyValue : null,
    firstCharge: first,
    frontRunnerNet: Number.isFinite(requested) ? requested : null,
    redemptions,
    netAsk: Number.isFinite(netAsk) ? netAsk : null,
    legalAllowance: Number.isFinite(calc.legal) ? calc.legal : a.legal_allowance,
    contingency: Number.isFinite(calc.contingency) ? calc.contingency : a.contingency,
  });
  return { redemptionsKnown, redemptions, first, picture };
}

function clearingName(label) {
  const text = String(label || "");
  if (/arrears/i.test(text)) return "mortgage arrears";
  if (/second charge/i.test(text)) return "second charge";
  return text;
}

export function frontRunnerPopupLines({ pocket, redemptions, items = [] } = {}) {
  const pocketN = Math.round(Number(pocket));
  const redN = Math.round(Number(redemptions));
  const pocketOk = Number.isFinite(pocketN) ? pocketN : 0;
  const redOk = Number.isFinite(redN) && redN > 0 ? redN : 0;
  const parts = (Array.isArray(items) ? items : [])
    .filter((item) => Number.isFinite(Number(item.amount)) && Number(item.amount) > 0)
    .map((item) => `${roundedPounds(Number(item.amount))} ${clearingName(item.label)}`);
  return {
    net: `FrontRunner ${roundedPounds(pocketOk + redOk)} net paid now.`,
    pocket: `In your pocket: ${roundedPounds(pocketOk)}`,
    box: `In your pocket ${roundedPounds(pocketOk)}`,
    amount: roundedPounds(pocketOk),
    clearing: redOk > 0 ? (parts.length ? `${roundedPounds(redOk)} clearing ${parts.join(" + ")}` : `${roundedPounds(redOk)} clearing`) : "",
    showRedemptions: redOk > 0,
  };
}

export function roundedPounds(value) {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(Math.round(value));
}

function fillTemplate(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
}

export function mainLoanPaysLine(mainNet, frGross) {
  const sums = reconcileFrontRunner({ pocket: 0, redemptions: 0, mainNet, frGross });
  if (!sums) return "";
  return fillTemplate(MAIN_LOAN_PAYS, {
    main: roundedPounds(sums.mainNet),
    gross: `${roundedPounds(sums.frGross)}*`,
    left: roundedPounds(sums.left),
  });
}

export function receiveBreakdownLine({ net, left, main, gross, total } = {}) {
  return fillTemplate(RECEIVE_BREAKDOWN, {
    net: roundedPounds(net),
    left: roundedPounds(left),
    main: roundedPounds(main),
    gross: `${roundedPounds(gross)}*`,
    total: roundedPounds(total),
  });
}

export function boostQuestionLine(original, cost) {
  return fillTemplate(BOOST_QUESTION, { original: roundedPounds(original), cost: roundedPounds(cost) });
}

export function boostYesOption({ raised, legal, original, contingency = 0 } = {}) {
  const values = {
    raised: roundedPounds(raised),
    legal: roundedPounds(legal),
    original: roundedPounds(original),
    contingency: roundedPounds(contingency),
  };
  return fillTemplate(contingency > 0 ? BOOST_YES_OPTION_WITH_CONTINGENCY : BOOST_YES_OPTION, values);
}

export function boostNoOption({ original, total, gross } = {}) {
  return fillTemplate(BOOST_NO_OPTION, {
    original: roundedPounds(original),
    total: roundedPounds(total),
    gross: roundedPounds(gross),
  });
}

export function costNoteLine(net, gross) {
  return fillTemplate(COST_NOTE, { net: roundedPounds(net), gross: `${roundedPounds(gross)}*` });
}

export function roundedFrontRunner({ pocket, redemptions, mainNet, frGross } = {}) {
  const sums = reconcileFrontRunner({ pocket, redemptions, mainNet, frGross });
  if (!sums) return { pocket: 0, redemptions: 0, net: 0, gross: null, main: null, cost: null, completion: null, total: null };
  return {
    pocket: sums.pocket,
    redemptions: sums.redemptions,
    net: sums.paidNow,
    gross: sums.frGross,
    main: sums.mainNet,
    cost: sums.cost,
    completion: sums.left,
    total: sums.totalReceived,
  };
}

export function contingencyQuestionLine(amount) {
  return fillTemplate(CONTINGENCY_QUESTION, { amount: roundedPounds(amount) });
}

export function boostBreakdown(sums) {
  if (!sums) return null;
  const parts = [
    `${roundedPounds(sums.original)} original`,
    `${roundedPounds(sums.cost)} FrontRunner cost`,
    `${roundedPounds(sums.legal)} legal allowance`,
  ];
  if (sums.contingency > 0) parts.push(`${roundedPounds(sums.contingency)} contingency`);
  return {
    original: roundedPounds(sums.original),
    raised: roundedPounds(sums.boostedMain),
    cost: `FrontRunner cost ${roundedPounds(sums.cost)}`,
    legal: `FrontRunner cost plus ${roundedPounds(sums.legal)} legal allowance`,
    equation: `Raised main loan ${roundedPounds(sums.boostedMain)} = ${parts.join(" + ")}`,
  };
}

export function storeRaisedMainLoan(clean) {
  if (!clean || typeof clean !== "object") return clean;
  const boost = clean.boost_yes === "Yes" || clean.boost_yes === true;
  if (clean.front_runner !== "Yes" || !boost) {
    delete clean.raised_main_loan;
    return clean;
  }
  const main = Number(clean.loan_amount);
  const redemptions = Number(clean.front_runner_redemptions);
  if (!Number.isFinite(main)) {
    delete clean.raised_main_loan;
    return clean;
  }
  const cost = Number.isFinite(redemptions) && redemptions > 0 ? Math.round(redemptions) : 0;
  const legal = Number.isFinite(Number(clean.legal_allowance)) ? Math.round(Number(clean.legal_allowance)) : DEFAULT_LEGAL_ALLOWANCE;
  const add = clean.contingency_yes === "Yes" || clean.contingency_yes === true;
  const contingency = add
    ? (Number.isFinite(Number(clean.contingency)) && Number(clean.contingency) > 0 ? Math.round(Number(clean.contingency)) : DEFAULT_CONTINGENCY)
    : 0;
  clean.raised_main_loan = Math.round(main) + cost + legal + contingency;
  return clean;
}

// Two illustrations of the same request. The original loan_amount is never rewritten.
export function loanScenarios(answers, frGross) {
  const a = { ...(answers || {}) };
  const savedPocket = money(a.front_runner_cash_to_borrower);
  const sliderPocket = money(a.front_runner_amount);
  const pocketChosen = Number.isFinite(savedPocket)
    ? savedPocket
    : (a.front_runner === "Yes" && Number.isFinite(sliderPocket) ? sliderPocket : null);
  if (pocketChosen == null) {
    delete a.front_runner_cash_to_borrower;
    delete a.front_runner_amount;
  }
  const view = illustrateFromAnswers(a);
  const main = Number.isFinite(view.picture.netLoan) ? Math.round(view.picture.netLoan) : null;
  const redemptions = Number.isFinite(view.redemptions) ? Math.round(view.redemptions) : null;
  // The net does not wait on the V1.3 quote or on the illustration being available.
  // In-pocket is the amount they asked to receive now; redemptions are the charges that must clear.
  let pocket = pocketChosen;
  const savedTotal = money(answers && answers.front_runner_total);
  const savedAmount = money(answers && answers.front_runner_amount);
  if (pocket == null && a.front_runner === "Yes" && Number.isFinite(savedTotal) && redemptions != null && Number.isFinite(savedAmount) && Math.round(savedAmount) === Math.round(savedTotal)) {
    pocket = Math.max(0, Math.round(savedTotal) - redemptions);
  }
  if (pocket == null && a.front_runner === "Yes" && redemptions != null) pocket = 0;
  if (pocket != null) pocket = Math.round(pocket);
  const frontRunner = pocket != null && redemptions != null ? frontRunnerAmount(redemptions, pocket) : null;
  const legal = Number.isFinite(view.picture.legal) ? view.picture.legal : DEFAULT_LEGAL_ALLOWANCE;
  const contingencyChosen = a.contingency_yes === "Yes" || a.front_runner_add_contingency === "Yes";
  const contingency = contingencyChosen
    ? (Number.isFinite(view.picture.contingency) && view.picture.contingency > 0 ? view.picture.contingency : DEFAULT_CONTINGENCY)
    : 0;
  const quoted = main != null && pocket != null && redemptions != null
    ? borrowerFrontRunnerCash({ pocket, redemptions, mainNet: main, legal, contingency })
    : null;
  const raised = quoted ? quoted.raised : null;
  void frGross;
  return {
    mainOnly: { label: "Main loan only (no Front Runner)", amount: main },
    withFrontRunner: {
      label: "With Front Runner",
      raised,
      frontRunner,
      redemptions,
      pocket,
      legal,
      contingency,
    },
  };
}

export function pocketHeadline(pocket, redemptions) {
  const pocketN = Math.round(Number(pocket));
  const redN = Math.round(Number(redemptions));
  const pocketOk = Number.isFinite(pocketN) && pocketN > 0 ? pocketN : 0;
  const redOk = Number.isFinite(redN) && redN > 0 ? redN : 0;
  if (pocketOk > 0) return { mode: "pocket", amount: pocketOk, phrase: "paid out to you in", redemptions: redOk };
  if (redOk > 0) return { mode: "redemptions", amount: redOk, phrase: "of redemptions cleared in", redemptions: redOk };
  return { mode: "none", amount: 0, phrase: "", redemptions: 0 };
}

export function fundsNeededLine(timescale) {
  const text = String(timescale || "").trim();
  return text ? `Funds needed: ${text}` : "";
}

export function cashFlowBlock(main, paidNow, gross, options = {}) {
  const sums = reconcileFrontRunner({
    pocket: paidNow,
    redemptions: 0,
    mainNet: main,
    frGross: gross,
    otherDeductions: options.otherDeductions,
  });
  if (!sums || !Number.isFinite(sums.frGross) || sums.frGross <= 0) return "";
  const moneyText = roundedPounds;
  const repaid = `${moneyText(sums.frGross)}*`;
  const exact = Number(gross);
  const rounding = Number.isFinite(exact) && Math.round(exact * 100) / 100 !== sums.frGross
    ? `<p class="fr-flow-detail">Front Runner gross ${pounds(exact)} rounds to ${moneyText(sums.frGross)}*.</p>`
    : "";
  const deductionLines = sums.otherDeductions.map((item) => `<p class="fr-flow-deduction">${esc(item.label)}: ${moneyText(item.amount)}</p>`).join("");
  const deductionText = sums.otherDeductions.map((item) => ` minus ${moneyText(item.amount)} ${esc(item.label)}`).join("");
  const cleared = options.redemptions == null ? sums.cost : Math.max(0, Math.round(Number(options.redemptions) || 0));
  const available = Math.max(0, sums.frGross - sums.paidNow - cleared);
  const totalReceived = sums.paidNow + available + sums.left;
  const left = moneyText(sums.left);
  const nowText = available > 0
    ? `${[sums.paidNow > 0 ? `${moneyText(sums.paidNow)} in your pocket` : "", `${moneyText(available)} available`].filter(Boolean).join(" and ")} plus ${left} left from the ${moneyText(sums.mainNet)} main loan.`
    : `${moneyText(sums.paidNow)} in your pocket plus ${left} left from the ${moneyText(sums.mainNet)} main loan.`;
  const chapter = `<div class="fr-chapter"><p class="fr-chapter-title">Now, when the main loan completes, this is what happens:</p><p>Your ${moneyText(sums.mainNet)} main loan completes.</p><p>The Front Runner (${repaid}) is repaid from it straight away.</p><p>That leaves you with ${left}.</p><p class="fr-guide">${esc(REPAYMENT_GUIDE)}</p></div>`;
  return `<div class="fr-flow"><p class="fr-flow-pays">Main loan ${moneyText(sums.mainNet)} net pays off the Front Runner gross of ${repaid}</p>${rounding}${deductionLines}<p class="fr-flow-detail">(${moneyText(sums.mainNet)} minus ${repaid} Front Runner repaid${deductionText} = ${left})</p>${chapter}<p class="fr-flow-total">Total you receive: ${moneyText(totalReceived)}. Redemptions cleared on your behalf are not included.</p><p class="fr-flow-detail">${nowText}</p><p class="fr-flow-cost">Redemptions cleared on your behalf: ${moneyText(cleared)}.</p></div>`;
}

function knownPounds(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function routeComparisonHtml({ original, raised, paidNow, cost, legal = 0, contingency = 0 } = {}) {
  const show = (n) => { const pounds = knownPounds(n); return pounds == null ? "To confirm" : roundedPounds(pounds); };
  const guide = (n) => { const pounds = knownPounds(n); return pounds == null ? "To confirm" : `${roundedPounds(pounds)}*`; };
  const originalText = show(original);
  const raisedN = knownPounds(raised);
  const costN = knownPounds(cost);
  const ready = raisedN != null && raisedN > 0 && costN != null && costN >= 0;
  const parts = [`${show(original)} requested`];
  if (ready) parts.push(`${guide(costN)} Front Runner cost`);
  if (ready && Number(legal) > 0) parts.push(`${show(legal)} legal allowance`);
  if (ready && Number(contingency) > 0) parts.push(`${show(contingency)} contingency`);
  const tie = ready ? `<p class="fr-route-tie">${guide(raisedN)} = ${parts.join(" + ")}.</p>` : "";
  return `<article class="fr-route"><h3>Main loan only, no Front Runner</h3><p class="fr-route-amount">${originalText}</p><p>The amount you requested.</p></article><article class="fr-route"><h3>Raised main loan with Front Runner</h3><p class="fr-route-amount">${ready ? guide(raisedN) : "To confirm"}</p><p>Nets you ${originalText} after the Front Runner is repaid, plus a fast payout of ${show(paidNow)} in 3–5 days.</p></article><p class="fr-route-same">Both routes leave you with the same ${originalText}; the Front Runner route adds speed.</p>${tie}`;
}

export function renderLoanScenarios(answers, frGross) {
  const a = answers || {};
  const scenarios = loanScenarios(a, frGross);
  const show = (n) => (Number.isFinite(n) ? roundedPounds(n) : "To confirm");
  const card = (title, figure, caption, rows, extra = "") => {
    const body = rows.map(([label, value]) => `<div class="fund-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("");
    return `<article class="loan-scenario"><h3>${esc(title)}</h3><p class="loan-scenario-amount">${esc(figure)}</p><p class="loan-scenario-caption">${esc(caption)}</p>${extra}${body}</article>`;
  };
  const urgency = fundsNeededLine(a.timescale);
  const urgencyHtml = urgency ? `<p class="loan-urgency">${esc(urgency)}</p>` : "";
  const main = card(scenarios.mainOnly.label, show(scenarios.mainOnly.amount), "Amount you requested", [], urgencyHtml);
  const chosen = a.front_runner === "Yes";
  const headline = chosen ? pocketHeadline(scenarios.withFrontRunner.pocket, scenarios.withFrontRunner.redemptions) : { mode: "none", amount: 0, redemptions: 0, phrase: "" };
  const headlineHtml = headline.mode === "none" ? "" : `<div class="fr-pocket-headline"><span class="fr-pocket-figure">${show(headline.amount)}</span><span class="fr-days-line">${esc(headline.phrase)} <span class="fr-days-num">3–5</span> working days</span></div>`;
  const flow = chosen && Number.isFinite(scenarios.withFrontRunner.pocket) && Number.isFinite(scenarios.withFrontRunner.redemptions)
    ? cashFlowBlock(scenarios.mainOnly.amount, scenarios.withFrontRunner.pocket, frontRunnerAmount(scenarios.withFrontRunner.redemptions, scenarios.withFrontRunner.pocket), { redemptions: scenarios.withFrontRunner.redemptions })
    : "";
  void frGross;
  const withRows = [
    ["Front Runner", show(scenarios.withFrontRunner.frontRunner)],
    ["Redemptions", show(scenarios.withFrontRunner.redemptions)],
    ["In your pocket", show(scenarios.withFrontRunner.pocket)],
  ].map(([label, value]) => `<div class="fund-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("");
  const request = scenarios.mainOnly.amount;
  const redemptions = scenarios.withFrontRunner.redemptions;
  const legal = Number.isFinite(scenarios.withFrontRunner.legal) ? scenarios.withFrontRunner.legal : 0;
  const contingency = Number.isFinite(scenarios.withFrontRunner.contingency) ? scenarios.withFrontRunner.contingency : 0;
  const facility = Number.isFinite(request) && Number.isFinite(redemptions) ? request + redemptions : null;
  const raisedParts = [`${show(facility)} facility`];
  if (legal > 0) raisedParts.push(`${show(legal)} legal allowance`);
  if (contingency > 0) raisedParts.push(`${show(contingency)} contingency`);
  const raisedLine = Number.isFinite(facility)
    ? `<p class="fr-flow-detail">${show(request)} requested + ${show(redemptions)} redemptions = ${show(facility)} facility. Raised main loan ${show(scenarios.withFrontRunner.raised)} = ${raisedParts.join(" + ")}.</p>`
    : "";
  const once = Number.isFinite(redemptions) && redemptions > 0
    ? `<p class="fr-redeem-under">Redemptions cleared separately: ${show(redemptions)}. Cleared on your behalf, and not included in the total you receive.</p>`
    : "";
  const withFrontRunner = `<article class="loan-scenario"><h3>${esc(scenarios.withFrontRunner.label)}</h3>${headlineHtml}<p class="loan-scenario-amount">${esc(show(scenarios.withFrontRunner.raised))}</p><p class="loan-scenario-caption">Raised main loan</p>${raisedLine}${withRows}${flow}</article>`;
  return `${once}<div class="loan-scenarios">${main}${withFrontRunner}</div>`;
}

function letterPounds(value) {
  return Number.isFinite(value) ? roundedPounds(value) : "To confirm";
}

export function renderRequirementsLetter(answers, { scenarios = "", date = "" } = {}) {
  const a = answers || {};
  const c = calculate(a);
  const breakdown = redemptionBreakdown(a);
  const name = String(a.full_name || "").trim() || "To confirm";
  const dated = String(date || "").trim() || "To confirm";
  const type = [a.asset_type, a.residential_type].filter(Boolean).join(", ") || "To confirm";
  const sqft = Number(a.square_footage);
  const floor = Number.isFinite(sqft) && sqft > 0 ? `${Math.round(sqft).toLocaleString("en-GB")} sq ft` : "To confirm";
  const tenure = a.property_tenure || "To confirm";
  const leaseYears = Number(a.lease_years_remaining);
  const lease = a.property_tenure === "Freehold"
    ? "Not applicable"
    : (a.property_tenure === "Leasehold" && Number.isInteger(leaseYears) ? `${leaseYears} years remaining` : "To confirm");
  const address = displayAddress(a.security_address, a.security_postcode);
  const replaces = a.charge_position === "First charge — replacing/clearing the current lender";
  const stays = a.charge_position === "Second charge — current mortgage stays in place" || a.charge_position === "Equitable charge / speed-loan route";
  const firstPosition = stays ? "Stays in place" : replaces ? "To be cleared" : "Position to confirm";
  const charges = [];
  if (a.first_charge_status === "No mortgage") charges.push("No first charge declared.");
  else {
    const lender = String(a.first_charge_lender || "").trim();
    charges.push(`First charge${lender ? ` — ${lender}` : ""} — ${letterPounds(c.first)} — ${firstPosition}${a.first_charge_status ? ` — ${a.first_charge_status}` : ""}`);
  }
  if (Number.isFinite(c.arrears) && c.arrears > 0) charges.push(`Mortgage arrears — ${letterPounds(c.arrears)} — to be cleared`);
  if (a.second_charges === "Yes" || (Number.isFinite(c.second) && c.second > 0)) {
    const lender = String(a.second_charge_lender || a.second_charge_provider || "").trim();
    charges.push(`Second charge${lender ? ` — ${lender}` : ""} — ${letterPounds(c.second)} — to be cleared`);
  }
  const onTop = a.redemption_structure === "Add on top of requested amount";
  const facilityValue = Number.isFinite(c.amount) && Number.isFinite(breakdown.total) ? c.amount + breakdown.total : null;
  const legalAdd = Number.isFinite(c.legal) ? c.legal : 0;
  const facilityLine = onTop && Number.isFinite(facilityValue)
    ? `<p class="lor-sum"><strong>${letterPounds(c.amount)} requested + ${letterPounds(breakdown.total)} redemptions = ${letterPounds(facilityValue)} facility. Raised main loan adds the ${letterPounds(legalAdd)} legal allowance${Number.isFinite(c.contingency) && c.contingency > 0 ? ` and the ${letterPounds(c.contingency)} contingency` : ""} on top of that facility.</strong></p>`
    : "";
  const scenarioPocket = a.front_runner === "Yes" ? loanScenarios(a).withFrontRunner.pocket : null;
  const pocket = a.front_runner === "Yes"
    ? scenarioPocket
    : (onTop && Number.isFinite(c.amount) ? c.amount : (Number.isFinite(c.cash) ? c.cash : null));
  const items = (breakdown.items || []).map((item) => `<div class="fund-row"><span>${esc(item.label)}</span><strong>${letterPounds(item.amount)}</strong></div>`).join("");
  const row = (label, value) => `<div class="fund-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  const title = scorecardTitle(a);
  return `<article class="lor-letter" aria-label="${esc(title)}"><img class="lor-logo" src="/logo.png" alt="Posfin Capital"><h2>${esc(title)}</h2><p class="lor-meta">${esc(dated)}<br>${esc(name)}</p><h3>1. Primary security</h3><p>${address ? esc(address) : "Address to confirm"}</p>${row("Property type", type)}${row("Floor area", floor)}${row("Tenure", tenure)}${row("Lease", lease)}${row("Estimated value", letterPounds(money(a.property_value)))}<h3>2. Existing charges</h3>${charges.map((line) => `<p>${esc(line)}</p>`).join("")}<h3>3. Facility requirements</h3>${row("Amount requested", letterPounds(c.amount))}<p>${onTop ? "Mandatory redemptions are added on top." : "Mandatory redemptions"}</p>${facilityLine}${items}${row("Mandatory redemptions", letterPounds(breakdown.total))}${row("In your pocket", letterPounds(pocket))}${row("Legal allowance", letterPounds(c.legal))}${row("Contingency", letterPounds(c.contingency))}<h3>4. Funding scenarios</h3>${scenarios}<div class="lor-close"><p>${esc(FRONT_RUNNER_REPOSSESSION)}</p><p>${esc(FRONT_RUNNER_STATUS)}</p></div></article>`;
}

function namedDeductions(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({
    label: String(item && item.label || "Other").trim() || "Other",
    amount: Math.round(Number(item && item.amount)),
  })).filter((item) => Number.isFinite(item.amount) && item.amount !== 0);
}

// One cash identity for the Front Runner section, the walk, the yes/no lines and the LOR.
// Gross is rounded to a pound first. Anything else taken off the leftover is named in otherDeductions.
// Legal allowance and contingency are added into the raised main loan; they are not silent leftovers.
export function reconcileFrontRunner({ pocket, redemptions, mainNet, frGross, legal = 0, contingency = 0, otherDeductions = [] } = {}) {
  const pocketN = Math.round(Number(pocket));
  const redemptionsN = Math.round(Number(redemptions));
  const mainN = Math.round(Number(mainNet));
  const grossExact = Number(frGross);
  const grossN = Math.round(grossExact);
  const legalN = Number.isFinite(Number(legal)) ? Math.round(Number(legal)) : 0;
  const contingencyN = Number.isFinite(Number(contingency)) ? Math.round(Number(contingency)) : 0;
  const deductions = namedDeductions(otherDeductions);
  const otherTotal = deductions.reduce((sum, item) => sum + item.amount, 0);
  if (![pocketN, redemptionsN, mainN, grossN].every((n) => Number.isFinite(n)) || pocketN < 0 || redemptionsN < 0) return null;
  const frNet = pocketN + redemptionsN;
  const repaid = grossN + legalN + contingencyN;
  const balance = mainN - repaid;
  const raisedMain = mainN + repaid;
  const cost = grossN - frNet;
  const left = mainN - grossN - otherTotal;
  const totalReceived = frNet + left;
  const raised = mainN + cost + legalN + contingencyN;
  const boostedBalance = raised - grossN;
  const boostedTotal = frNet + boostedBalance;
  return {
    pocket: pocketN,
    redemptions: redemptionsN,
    paidNow: frNet,
    frNet,
    frGross: grossN,
    frGrossExact: Math.round(grossExact * 100) / 100,
    legal: legalN,
    contingency: contingencyN,
    otherDeductions: deductions,
    otherTotal,
    mainNet: mainN,
    repaid,
    balance,
    cost,
    left,
    completionBalance: left,
    totalReceived,
    boostedMain: raised,
    raised,
    boostedBalance,
    boostedTotal,
    original: mainN,
    raisedMain,
  };
}

// Borrower-facing cash sum. The main loan repays the in-pocket amount plus the
// mandatory redemptions. That repayment is not grossed up, and the cost is the
// redemptions: the part that clears a charge instead of landing in the pocket.
// For £55,000 in pocket and £15,000 of redemptions on a £200,000 main loan:
// cost £15,000, £130,000 left, £185,000 total.
export function borrowerFrontRunnerCash({ pocket, redemptions, mainNet, legal = 0, contingency = 0, otherDeductions = [] } = {}) {
  const pocketN = knownPounds(pocket);
  const redemptionsN = knownPounds(redemptions);
  const mainN = knownPounds(mainNet);
  if (pocketN == null || redemptionsN == null || mainN == null || pocketN < 0 || redemptionsN < 0) return null;
  const facility = frontRunnerAmount(redemptionsN, pocketN);
  const sums = reconcileFrontRunner({
    pocket: pocketN,
    redemptions: 0,
    mainNet,
    frGross: facility,
    legal,
    contingency,
    otherDeductions,
  });
  if (!sums) return null;
  const available = Math.max(0, facility - redemptionsN - pocketN);
  const receivedNow = pocketN + available;
  const cost = redemptionsN;
  const raised = mainN + cost + sums.legal + sums.contingency;
  return {
    ...sums,
    redemptions: redemptionsN,
    available,
    receivedNow,
    cost,
    paidNow: pocketN,
    totalReceived: receivedNow + sums.left,
    raised,
    boostedMain: raised,
    boostedBalance: raised - facility,
    boostedTotal: receivedNow + (raised - facility),
  };
}

export function frontRunnerWalk({ redemptions, pocket, mainNet } = {}) {
  const sums = borrowerFrontRunnerCash({ redemptions, pocket, mainNet });
  if (!sums) return null;
  return {
    redemptions: sums.redemptions,
    pocket: sums.pocket,
    net: sums.frGross,
    gross: sums.frGross,
    mainNet: sums.mainNet,
    repaid: sums.frGross,
    extra: sums.left,
    premium: sums.cost,
    total: sums.totalReceived,
    original: sums.mainNet,
    raisedMain: sums.raised,
  };
}

export function clientResultLines(picture, frGross) {
  if (!picture || !Number.isFinite(picture.redemptions)) return [];
  const pocket = Number.isFinite(picture.cashToBorrower) ? picture.cashToBorrower : picture.amount;
  const walk = frontRunnerWalk({
    redemptions: picture.redemptions,
    pocket,
    mainNet: picture.netLoan,
    frGross,
  });
  if (!walk) return [];
  const show = (n) => (Number.isFinite(n) ? roundedPounds(n) : "To confirm");
  const lines = [
    `Front Runner ${show(walk.net)} net repays as ${show(walk.gross)} gross`,
    `${MAIN_LOAN_COMPLETION_LABEL} ${show(walk.extra)}`,
  ];
  if (Number.isFinite(walk.gross) && Number.isFinite(walk.mainNet)) lines.push(mainLoanPaysLine(walk.mainNet, walk.gross));
  return lines;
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
    INTRO_POPUP.highlight,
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
    "In your pocket now",
    FRONT_RUNNER_BEST_EFFORTS,
    MAIN_LOAN_COMPLETION_LABEL,
    MAIN_LOAN_PAYS,
    BOOST_QUESTION,
    FRONT_RUNNER_FOLLOW_ON,
    FRONT_RUNNER_TIMING,
    FRONT_RUNNER_TIMING_REST,
    FRONT_RUNNER_TIMING_CAVEAT,
    FRONT_RUNNER_PAID_NOW,
    FRONT_RUNNER_ZERO_COSTS,
    FRONT_RUNNER_TEASER,
    MAIN_LOAN_POSSIBLE_COSTS,
    FRONT_RUNNER_COST_NOTE,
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
  return `<div id="frontRunner" class="fr-block hide"><div class="fr-card"><div id="frTeaser" class="fr-teaser" hidden><p>${esc(FRONT_RUNNER_TEASER)}</p></div><div id="frFigures"><p class="fr-offer-banner" id="frOfferBanner" hidden></p><div class="fr-choice"><label class="l" for="front_runner">Front Runner</label><select id="front_runner" name="front_runner">${options(FRONT_RUNNER_CHOICE)}</select><div class="err" id="e_front_runner"></div></div><p class="fr-paid-now">${esc(FRONT_RUNNER_PAID_NOW)}</p><div class="fr-costs"><p class="fr-cost-fr">${esc(FRONT_RUNNER_ZERO_COSTS)}</p><p class="fr-cost-main">${esc(MAIN_LOAN_POSSIBLE_COSTS)}</p></div><div id="frontRunnerYes" class="fr-body hide"><div id="frRouteCompare" class="fr-routes"></div><p class="fr-rule">${esc(REDEMPTION_RULE)}</p><p id="frontRunnerUnavailable" class="fr-unavailable hide"></p><div id="frontRunnerOffer"><div class="fr-pocket-headline" id="frPocketHeadline" hidden><span class="fr-pocket-figure" id="frPocketHeadlineAmount"></span><span class="fr-days-line"><span id="frPocketHeadlinePhrase"></span> <span class="fr-days-num">3–5</span> working days</span></div><p class="fr-redeem-under" id="frHeadlineRedemptions" hidden></p><div id="frontRunnerRedemptionWrap"><label class="l" for="front_runner_redemptions">Mandatory redemptions to clear (£)</label><input type="text" id="front_runner_redemptions" name="front_runner_redemptions" inputmode="numeric" autocomplete="off" maxlength="14"><div class="err" id="e_front_runner_redemptions"></div></div><p id="frontRunnerEligibility" class="fr-eligibility"></p><p class="why">${esc(FRONT_RUNNER_BEST_EFFORTS)}</p><div id="frontRunnerSliderWrap" class="fr-slider-card"><label class="l" for="front_runner_amount">In your pocket now</label><output id="frontRunnerChosen" for="front_runner_amount"></output><input class="fr-slider" type="range" id="front_runner_amount" name="front_runner_amount" min="0" max="10000000" step="${POCKET_STEP}" value="0" aria-label="In your pocket now"><p id="frontRunnerMax" class="fr-max"></p></div><button type="button" class="btn btn-teal fr-how" id="openFrontRunnerDiagram">See how it would work</button><div id="frontRunnerResults" class="fr-results" hidden></div><p class="fr-note" id="frontRunnerLenderNote">${esc(LENDER_CONFIRMATION)}</p><div class="grid"><div><label class="l" for="legal_allowance">Legal allowance (£)</label><input type="text" id="legal_allowance" name="legal_allowance" inputmode="numeric" autocomplete="off" value="2000"></div><div><label class="l" for="contingency">Contingency (£)</label><input type="text" id="contingency" name="contingency" inputmode="numeric" autocomplete="off" value="5000"></div></div><p class="fr-solicitor" id="frSolicitorChosen"></p><p class="why fr-info">${esc(BUSINESS_USE_INFO)}</p><label class="chk fr-declare"><input type="checkbox" id="declared" name="declared"><span>${esc(BUSINESS_USE_CHECKBOX)}</span></label><input type="hidden" id="declared_at" name="declared_at"><p class="why fr-note">${esc(INDICATIVE_LINE)}</p></div>${staff}</div></div></div></div>`;
}

function modalHtml(id, popup, teal) {
  const caveat = popup.caveat ? `<p id="${id}Caveat" class="fr-caveat">${esc(popup.caveat)}</p>` : "";
  const highlight = popup.highlight ? `<p id="${id}Speed" class="fr-speed">${esc(popup.highlight)}</p>` : "";
  const described = [popup.highlight ? `${id}Speed` : "", `${id}Body`, popup.caveat ? `${id}Caveat` : ""].filter(Boolean).join(" ");
  return `<div class="fr-modal${teal ? " fr-modal-teal" : ""}" id="${id}" hidden><div class="fr-dialog${teal ? " fr-dialog-teal" : ""}" role="dialog" aria-modal="true" aria-labelledby="${id}Title" aria-describedby="${described}"><h2 id="${id}Title">${esc(popup.title)}</h2>${highlight}<p id="${id}Body">${esc(popup.body)}</p>${caveat}<button class="btn btn-primary fr-cta" type="button">${esc(popup.button)}</button></div></div>`;
}

export function introModalHtml() {
  return modalHtml("frontRunnerIntro", INTRO_POPUP, false).replace(
    `<button class="btn btn-primary fr-cta" type="button">${esc(INTRO_POPUP.button)}</button>`,
    `<p class="fr-asterisk">${esc(FRONT_RUNNER_COST_NOTE)}</p><button class="btn btn-primary fr-cta" type="button">${esc(INTRO_POPUP.button)}</button>`
  );
}

export function speedModalHtml() {
  return modalHtml("frontRunnerSpeed", { ...SPEED_POPUP, body: FRONT_RUNNER_TIMING_REST }, true).replace(
    `<p id="frontRunnerSpeedBody">`,
    `${frontRunnerDaysHtml("frSpeedDays")}<p id="frontRunnerSpeedBody">`
  );
}

export const FRONT_RUNNER_BEST_EFFORTS = "We'll do our best to place a Front Runner for you and will let you know if we can get it.";

export function frontRunnerDiagramHtml() {
  return `<div class="fr-modal" id="frontRunnerDiagram" hidden><div class="fr-dialog" role="dialog" aria-modal="true" aria-labelledby="frontRunnerDiagramTitle">${frontRunnerDaysHtml("frTimingHero")}<p class="fr-hero-caveat">${esc(FRONT_RUNNER_TIMING_CAVEAT)}</p><h2 id="frontRunnerDiagramTitle">Front Runner</h2><p id="frPocket" class="fr-pocket-box">In your pocket <strong id="frPocketFig"></strong></p><p id="frBest">${esc(POPUP_BEST)}</p><p id="frNow" class="fr-now"></p><p id="frPocketLine" class="fr-pocket-line"></p><div id="frRedemptions" hidden><p id="frClears" class="fr-mini"></p></div><p id="frRepaid"></p><p class="fr-guide" id="frRepayGuide">${esc(REPAYMENT_GUIDE)}</p><p id="frMainPays"></p><div class="fr-chapter" id="frCompletion"><p class="fr-chapter-title">Now, when the main loan completes, this is what happens:</p><p id="frCompletionOpen"></p><p id="frCompletionRepay"></p><p id="frCompletionLeft"></p></div><p id="frBalanceLine" hidden></p><p id="frTotalLine"></p><p id="frReceiveNote" class="fr-receive"></p><p id="frPremiumLine"></p><p id="frCostNote" class="fr-mini"></p><p class="fr-mini" id="frNetFig" hidden></p><p class="fr-mini" id="frGrossFig" hidden></p><p class="fr-mini" id="frBalance" hidden></p><button type="button" class="fr-adjust" id="frAdjustPocket">Adjust in your pocket</button><div class="fr-boost" id="frBoost"><p id="frRaise"></p><div class="fr-outcomes"><label class="fr-outcome" id="frOutcomeYes"><input type="radio" name="fr_boost" value="Yes"><span class="fr-outcome-kicker">Yes</span><span id="frBoostYesLabel">Yes</span></label><label class="fr-outcome" id="frOutcomeNo"><input type="radio" name="fr_boost" value="No"><span class="fr-outcome-kicker">No</span><span id="frBoostNoLabel">No</span></label></div><div id="frBoostYes" hidden><div class="fr-compare" id="frCompare"><p id="frOriginal"></p><span class="fr-compare-arrow" aria-hidden="true">→</span><p id="frRaised"></p></div><p id="frCostLine"></p><p id="frLegalLine"></p><p id="frRaisedEquation"></p><p class="fr-contingency-ask"><span id="frContingencyQ"></span> <span class="fr-optional">Optional</span></p><label class="chk"><input type="radio" name="fr_add_contingency" value="Yes"> Yes</label><label class="chk"><input type="radio" name="fr_add_contingency" value="No"> No</label></div><p id="frFollowOn">${esc(FRONT_RUNNER_FOLLOW_ON)}</p></div><input type="hidden" id="boost_yes"><input type="hidden" id="contingency_yes"><input type="hidden" id="raised_main_loan"><input type="hidden" id="front_runner_add_contingency"><section class="fr-engagement" aria-label="Engagement"><p>It is not a standalone facility and placement is not guaranteed.</p><p>${esc(FRONT_RUNNER_STATUS)}</p><p>${esc(FRONT_RUNNER_REPOSSESSION)}</p></section><p class="why fr-note">${esc(INDICATIVE_LINE)}</p><div id="frPocketPay" class="fr-pay"><div class="fr-pocket-headline" id="frPocketClose"><span class="fr-pocket-figure" id="frPocketCloseAmount"></span><span class="fr-days-line">paid into your account in the next <span class="fr-days-num">3–5</span> days</span></div><label for="frPocketAmount">${esc(POCKET_PROMPT)}</label><div class="fr-stepper"><button type="button" id="frPocketDown" aria-label="Decrease in-pocket amount">−</button><input id="frPocketAmount" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done"><button type="button" id="frPocketUp" aria-label="Increase in-pocket amount">+</button></div><input id="frPocketSlider" type="range" min="0" step="5000" value="0" aria-label="In your pocket in the next three to five days"></div><p class="fr-asterisk">${esc(FRONT_RUNNER_COST_NOTE)}</p><button class="btn btn-primary fr-cta" type="button">Continue</button></div></div>`;
}

export function applyFrontRunnerSave(clean) {
  if (!clean || typeof clean !== "object") return clean;
  const mapped = solicitorFromPreference(clean.panel_solicitor_opt_in);
  if (mapped) clean.solicitor_option = mapped;
  if (clean.front_runner !== "Yes") {
    delete clean.front_runner_amount;
    delete clean.front_runner_cash_to_borrower;
    delete clean.front_runner_total;
    delete clean.front_runner_ltv;
    delete clean.front_runner_gross;
    delete clean.front_runner_redemptions;
    delete clean.legal_allowance;
    delete clean.contingency;
    delete clean.solicitor_option;
    delete clean.declared;
    delete clean.declared_at;
    delete clean.front_runner_add_contingency;
    delete clean.boost_yes;
    delete clean.contingency_yes;
    delete clean.raised_main_loan;
    return clean;
  }
  const loan = money(clean.loan_amount);
  if (!Number.isFinite(loan) || loanAmountProblem(loan)) {
    delete clean.front_runner_amount;
    delete clean.front_runner_cash_to_borrower;
    delete clean.front_runner_total;
    delete clean.front_runner_ltv;
    delete clean.front_runner_gross;
    return clean;
  }
  const view = illustrateFromAnswers(clean);
  const picture = view.picture;
  if (!picture.available || !Number.isFinite(picture.amount) || !Number.isFinite(picture.frontRunnerTotal) || picture.frontRunnerTotal < (picture.redemptions || 0)) {
    delete clean.front_runner_amount;
    delete clean.front_runner_cash_to_borrower;
    delete clean.front_runner_total;
    delete clean.front_runner_ltv;
    delete clean.front_runner_gross;
  } else {
    clean.front_runner_total = picture.frontRunnerTotal;
    clean.front_runner_amount = picture.frontRunnerTotal;
    clean.front_runner_cash_to_borrower = picture.cashToBorrower;
    if (Number.isFinite(picture.ltv)) clean.front_runner_ltv = picture.ltv;
    else delete clean.front_runner_ltv;
    if (Number.isFinite(picture.gross)) clean.front_runner_gross = picture.gross;
    else delete clean.front_runner_gross;
  }
  if (Number.isFinite(view.redemptions)) clean.front_runner_redemptions = view.redemptions;
  else delete clean.front_runner_redemptions;
  clean.legal_allowance = picture.legal;
  clean.contingency = picture.contingency;
  if (clean.contingency_yes === "Yes" || clean.contingency_yes === "No") clean.front_runner_add_contingency = clean.contingency_yes;
  else if (clean.front_runner_add_contingency === "Yes" || clean.front_runner_add_contingency === "No") clean.contingency_yes = clean.front_runner_add_contingency;
  if (clean.front_runner_add_contingency !== "Yes" && clean.front_runner_add_contingency !== "No") delete clean.front_runner_add_contingency;
  if (clean.boost_yes !== "Yes" && clean.boost_yes !== "No") delete clean.boost_yes;
  if (clean.contingency_yes !== "Yes" && clean.contingency_yes !== "No") delete clean.contingency_yes;
  if (clean.boost_yes !== "Yes") delete clean.raised_main_loan;
  if (clean.declared === true) {
    if (!ISO_STAMP.test(String(clean.declared_at || ""))) delete clean.declared_at;
  } else if (clean.declared === false) {
    delete clean.declared_at;
  }
  return clean;
}
