// Equity for the hot-lead lane. Uses the stated fact-find figures, and an AVM
// estimate when the existing pre-LOR enrichment has one. An indicative
// comparable figure is not treated as an AVM. EPC confirms a certificate match
// only; it does not create a value.
import { money } from '../ff-finance.js';

function positiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function equityFromPreLor({ answers = {}, avm = null, epc = null } = {}) {
  const stated = money(answers.property_value);
  const statedValue = Number.isFinite(stated) && stated > 0 ? stated : null;
  const estimate = positiveNumber(avm && avm.estimate);
  const realAvm = !!(estimate && avm && avm.status === 'ok' && avm.kind !== 'indicative');
  const value = realAvm ? estimate : statedValue;
  const source = realAvm ? 'avm' : (statedValue ? 'stated' : null);
  const epcMatched = !!(epc && (epc.status === 'matched' || epc.rating));
  if (value == null) return { known: false, positive: false, equity: null, value: null, charges: null, source: null, epcMatched };
  const balanceKnown = Number.isFinite(money(answers.first_charge_balance));
  if (!answers.first_charge_status && !balanceKnown) {
    return { known: false, positive: false, equity: null, value, charges: null, source, epcMatched };
  }
  const noMortgage = answers.first_charge_status === 'No mortgage';
  const firstRaw = noMortgage ? 0 : money(answers.first_charge_balance);
  const secondRaw = answers.second_charges === 'No' ? 0 : money(answers.second_charge_balance);
  const first = Number.isFinite(firstRaw) && firstRaw > 0 ? firstRaw : 0;
  const second = Number.isFinite(secondRaw) && secondRaw > 0 ? secondRaw : 0;
  const charges = first + second;
  const equity = value - charges;
  return { known: true, positive: equity > 0, equity, value, charges, source, epcMatched };
}

export function engagementHigh(state) {
  const answers = (state && state.answers) || {};
  const filled = ['full_name', 'security_postcode', 'property_value', 'loan_amount'].filter((key) => {
    const value = answers[key];
    return value != null && String(value).trim() !== '';
  }).length;
  const urgent = answers.timescale === 'As soon as possible' || state.callAccepted === true;
  return (state.inboundCount || 0) >= 4 && filled >= 3 && urgent;
}

export function planEffects(prev, next, equity) {
  const before = prev || {};
  return {
    hot: before.hotAlerted !== true && engagementHigh(next) && equity && equity.positive === true,
    call: before.callTasked !== true && next && next.callAccepted === true,
  };
}
