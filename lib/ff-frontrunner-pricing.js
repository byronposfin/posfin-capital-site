// Notting Hill Finance loan calculator, sheet NH LOAN Calculator V1.3.
// Last edited 5 Mar 2026. Server only. The fact-find page must not import this file.
// brokerFee = the higher of 12% of the net loan and £3,500
// S = net + brokerFee + £895
// I = S × 2.5% × term in months
// facility = I − £895
// gross = S + I + facility
import { illustrateFromAnswers, storeRaisedMainLoan } from "./ff-front-runner.js";

export const NHF_DEFAULT_TERM_MONTHS = 3;
const BROKER_FEE_RATE = 0.12;
export const BROKER_FEE_FLOOR = 3500;
const MONTHLY_RATE = 0.025;
const LEGAL_COSTS = 895;

function roundPence(value) {
  return Math.round(value * 100) / 100;
}

export function brokerFee(net) {
  if (!Number.isFinite(net) || net < 0) return null;
  return Math.max(roundPence(net * BROKER_FEE_RATE), BROKER_FEE_FLOOR);
}

export function priceNhf(net, termMonths = NHF_DEFAULT_TERM_MONTHS) {
  if (!Number.isFinite(net) || net < 0) return null;
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 360) return null;
  const fee = brokerFee(net);
  const s = net + fee + LEGAL_COSTS;
  const interest = s * MONTHLY_RATE * termMonths;
  const facilityFee = interest - LEGAL_COSTS;
  return { gross: roundPence(s + interest + facilityFee), brokerFee: fee };
}

export function quoteFrontRunner(answers, termMonths = NHF_DEFAULT_TERM_MONTHS) {
  const view = illustrateFromAnswers(answers || {});
  const picture = view.picture;
  if (!picture || !picture.available || !Number.isFinite(picture.starting) || !Number.isFinite(picture.netLoan)) return null;
  const priced = priceNhf(picture.starting, termMonths);
  if (!priced) return null;
  const premium = roundPence(priced.gross - picture.starting);
  return {
    amount: picture.amount,
    maximum: picture.maximum,
    ltv: picture.ltv,
    netLoan: picture.netLoan,
    grossLoan: roundPence(picture.netLoan + premium + picture.legal + picture.contingency),
    redemptions: picture.redemptions,
    pricedNet: picture.starting,
    formulaGross: priced.gross,
  };
}

export function applyStoredQuote(clean, termMonths = NHF_DEFAULT_TERM_MONTHS) {
  if (!clean || clean.front_runner !== "Yes") return clean;
  const quoted = quoteFrontRunner(clean, termMonths);
  if (!quoted) {
    delete clean.front_runner_gross;
    return clean;
  }
  clean.front_runner_gross = quoted.pricedNet;
  if (Number.isFinite(quoted.pricedNet)) {
    clean.front_runner_amount = quoted.pricedNet;
    clean.front_runner_total = quoted.pricedNet;
  }
  if (Number.isFinite(quoted.redemptions)) clean.front_runner_redemptions = quoted.redemptions;
  if (!Number.isFinite(Number(clean.front_runner_cash_to_borrower)) && Number.isFinite(quoted.pricedNet) && Number.isFinite(quoted.redemptions)) {
    clean.front_runner_cash_to_borrower = Math.max(0, Math.round(quoted.pricedNet) - Math.round(quoted.redemptions));
  }
  if (Number.isFinite(quoted.ltv)) clean.front_runner_ltv = quoted.ltv;
  else delete clean.front_runner_ltv;
  storeRaisedMainLoan(clean);
  return clean;
}

export function formatQuotePounds(value) {
  if (!Number.isFinite(value)) return "";
  const rounded = roundPence(value);
  const pence = Math.round(Math.abs(rounded) * 100) % 100 !== 0;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: pence ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}
