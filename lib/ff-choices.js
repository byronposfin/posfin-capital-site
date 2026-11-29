// Fixed choices for the UK fact find. Stored values stay plain strings.

export const SQFT_PER_SQM = 10.7639;

export function parseAreaEntry(raw) {
  const text = String(raw ?? "").replace(/,/g, "").trim();
  if (!text) return null;
  if (!/^\d+(?:\.\d+)?$/.test(text)) return NaN;
  return Number(text);
}

export function areaToSqft(raw, unit) {
  const n = parseAreaEntry(raw);
  if (n == null || Number.isNaN(n)) return n;
  return Math.round(unit === "sqm" ? n * SQFT_PER_SQM : n);
}

export const LOAN_MIN = 100000;
export const LOAN_STEP = 5000;
export const LOAN_MAX = 100000000;
export const LOAN_STEP_MESSAGE = "Minimum loan is £100,000, in £5,000 steps.";

export function loanAmountSteps() {
  const steps = [];
  for (let n = LOAN_MIN; n <= LOAN_MAX; n += LOAN_STEP) steps.push(n);
  return steps;
}

export function loanAmountProblem(value) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (n > LOAN_MAX) return "Enter an amount up to £100,000,000.";
  if (n < LOAN_MIN || n % LOAN_STEP !== 0) return LOAN_STEP_MESSAGE;
  return "";
}

export function nearestLoanStep(amount, steps = loanAmountSteps()) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return steps[0];
  let best = steps[0];
  let bestDist = Math.abs(n - best);
  for (const step of steps) {
    const dist = Math.abs(n - step);
    if (dist < bestDist) { best = step; bestDist = dist; }
  }
  return best;
}

const MORTGAGE = [
  "Accord Mortgages", "Aldermore", "Atom Bank", "Bank of Ireland", "Barclays",
  "Bath Building Society", "Beverley Building Society", "Bluestone Mortgages",
  "Cambridge Building Society", "Chorley Building Society", "Clydesdale Bank",
  "Coventry Building Society", "Cumberland Building Society", "Darlington Building Society",
  "Dudley Building Society", "Earl Shilton Building Society", "Ecology Building Society",
  "Family Building Society", "First Direct", "Foundation Home Loans", "Furness Building Society",
  "Gatehouse Bank", "Halifax", "Hanley Economic Building Society", "Hinckley & Rugby Building Society",
  "Hodge", "HSBC", "Kensington Mortgages", "Kent Reliance", "Leeds Building Society",
  "Leek Building Society", "Lloyds Bank", "Loughborough Building Society", "Mansfield Building Society",
  "Market Harborough Building Society", "Marsden Building Society", "Melton Mowbray Building Society",
  "Metro Bank", "Monmouthshire Building Society", "More2Life", "Nationwide", "NatWest",
  "Newbury Building Society", "Newcastle Building Society", "Nottingham Building Society",
  "Paragon", "Pepper Money", "Precise Mortgages", "Principality Building Society",
  "Royal Bank of Scotland", "Saffron Building Society", "Santander", "Scottish Widows",
  "Skipton Building Society", "Stafford Railway Building Society", "Swansea Building Society",
  "Tesco Bank", "The Mortgage Lender", "The Mortgage Works", "Tipton & Coseley Building Society",
  "Ulster Bank", "Vida Homeloans", "Virgin Money", "West Bromwich Building Society", "Yorkshire Building Society"
];

const BRIDGING = [
  "Allica Bank", "Avamore Capital", "Black & White Bridging", "Bridgeco", "Castle Trust Bank",
  "Fiduciam", "Finance Bridge", "Glenhawk", "Hampshire Trust Bank", "Hope Capital",
  "InterBay Commercial", "LendInvest", "Lendhub", "Masthaven", "MFS (Market Financial Solutions)",
  "MT Finance", "Octopus Real Estate", "Precise Second Charge", "Roma Finance", "Shawbrook",
  "Together", "United Trust Bank", "Vida Bridging", "West One Loans"
];

// Shorter charge labels are folded into these. Do not also list "HMRC" or "Local authority charge".
const CHARGES = [];

// Saved second-charge names. Shown first on the page-four combobox, before typing.
export const PINNED_SECOND_CHARGES = ["HMRC charge", "Council tax (borough council)"];

function sortedUnique(list) {
  return [...new Set(list)].sort((a, b) => a.localeCompare(b, "en-GB"));
}

export function lenderGroups(includeCharges = false) {
  const groups = [];
  if (includeCharges) groups.push(["Common second charges", PINNED_SECOND_CHARGES.slice()]);
  groups.push(
    ["Mortgage lenders", sortedUnique(MORTGAGE)],
    ["Bridging lenders", sortedUnique(BRIDGING)]
  );
  if (includeCharges && CHARGES.length) groups.push(["Charges", sortedUnique(CHARGES)]);
  return groups;
}

function chargeKey(value) {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

// A shorter label is the same saved option when the longer one continues with a space or bracket.
function chargeNamesNear(shorter, longer) {
  if (!shorter || shorter === longer) return shorter === longer;
  if (!longer.startsWith(shorter)) return false;
  const next = longer[shorter.length];
  return next === " " || next === "(";
}

export function canonicalSecondChargeName(value) {
  const raw = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const key = chargeKey(raw);
  if (key === "local authority charge" || key === "local authority") return "Council tax (borough council)";
  const names = lenderNames(true);
  const exact = names.find((name) => chargeKey(name) === key);
  if (exact) return exact;
  const hits = names.filter((name) => chargeNamesNear(key, chargeKey(name)));
  if (hits.length === 1) return hits[0];
  return raw;
}

export function lenderNames(includeCharges = false) {
  const names = [];
  for (const [, items] of lenderGroups(includeCharges)) names.push(...items);
  return names;
}

export function matchLender(value, groups) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const q = raw.toLowerCase();
  if (q === "other") return "Other";
  for (const [, items] of groups) {
    const hit = items.find((name) => name.toLowerCase() === q);
    if (hit) return hit;
  }
  return raw;
}

export const EXIT_SALE = "Sale of the security property (preferred)";
export const EXIT_OTHER_SALE = "Sale of another property";
export const EXIT_OTHER = "Other";
export const EXIT_OPTIONS = [
  EXIT_SALE,
  EXIT_OTHER_SALE,
  "Refinance to a residential mortgage",
  "Refinance to a buy-to-let mortgage",
  "Refinance to a commercial mortgage",
  "Refinance via equity release",
  "Refinance onto development exit finance",
  "Sale of completed development units",
  "Sale of a business or business assets",
  "Monthly repayments from income",
  "Lump sum from savings or investments",
  "Pension lump sum",
  "Inheritance or estate proceeds",
  "Expected funds from a legal settlement or other receivable",
  EXIT_OTHER
];

const DIP = new Set([
  "Refinance to a residential mortgage",
  "Refinance to a buy-to-let mortgage",
  "Refinance to a commercial mortgage",
  "Refinance via equity release",
  "Refinance onto development exit finance"
]);

const LISTING_NOTE = "For a regulated loan, the property will probably need to be listed for sale before the loan completes.";
const DIP_NOTE = "You'll need a Decision in Principle (DIP) or Mortgage in Principle at or before completion.";
const EQUITY_DIP = "You'll need a Decision in Principle (DIP) at or before completion.";

export function isRegulatedEnquiry(answers) {
  const a = answers || {};
  const explicit = String(a.regulated ?? a.regulation ?? "").trim().toLowerCase();
  if (explicit === "regulated" || explicit === "yes" || explicit === "true") return true;
  if (explicit === "unregulated" || explicit === "no" || explicit === "false") return false;
  if (a.home_equals_security === true || a.home_equals_security === "Yes") return true;
  const occupier = String(a.occupier ?? a.occupancy ?? a.residential_occupation ?? "").trim();
  if (occupier && !/no|never|investment|let|tenant|vacant/i.test(occupier)) return true;
  return false;
}

export function exitEvidence(plan, regulated) {
  if (plan === EXIT_SALE || plan === EXIT_OTHER_SALE) return regulated ? "listing" : null;
  if (DIP.has(plan)) return "DIP";
  return null;
}

export function exitHelper(plan, regulated) {
  if (plan === EXIT_SALE) {
    return "Usually the most straightforward exit for lenders to approve." + (regulated ? " " + LISTING_NOTE : "");
  }
  if (plan === EXIT_OTHER_SALE) return regulated ? LISTING_NOTE : "";
  if (plan === "Refinance via equity release" || plan === "Refinance onto development exit finance") return EQUITY_DIP;
  if (DIP.has(plan)) return DIP_NOTE;
  return "";
}

export const CHARGE_STATUS = [
  "Up to date",
  "In arrears",
  "Enforcement, receivers or repossession action",
  "No mortgage"
];

const STATUS_MAP = {
  "Up to date": "Up to date",
  "In arrears": "In arrears",
  "Enforcement, receivers or repossession action": "Enforcement, receivers or repossession action",
  "No mortgage": "No mortgage",
  "Running normally — payments up to date": "Up to date",
  "Term ending or ended within 6 months": "Up to date"
};

export function mapChargeStatus(value) {
  const s = String(value ?? "").trim();
  return STATUS_MAP[s] || "";
}
