// Shared borrower-declared preview build-up. No lender eligibility or pricing claims.
// One sentence. Shown only while an existing mortgage stays in place.
export const MORTGAGE_STAYS_RATE_LINE = "That means you keep your existing mortgage and continue to enjoy its rate.";

const ACTIVE_MORTGAGE_STATUS = new Set([
  "Current mortgage in term",
  "Mortgage expiring within 3 months",
  "Mortgage expiring within 6 months",
]);

export function showMortgageStaysRateLine(a) {
  if (!a || !a.property_first_charge_status) return false;
  if (a.first_charge_status === "No mortgage") return false;
  if (a.property_first_charge_status === "Mortgage expired") return false;
  return ACTIVE_MORTGAGE_STATUS.has(a.property_first_charge_status);
}

export function money(value) {
  if (value === null || value === undefined) return null;
  let text=String(value).replace(/[\u00A0\u202F\u2007\u2009\u200A]/g,' ').trim();
  if (text === '') return null;
  if (/^(?:not sure|unknown|tbc|to confirm)$/i.test(text)) return null;
  text=text.replace(/[￡₤]/g,'£').replace(/(\d)\s+(?=\d)/g,'$1');
  // 200k / £1.5m style shorthand. Ranges such as 40-50k stay invalid.
  const suffix=/^(?:£\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,6}))?\s*([kKmM])$/.exec(text);
  if (suffix) {
    const n=Number(suffix[1].replace(/,/g,'')+(suffix[2]?'.'+suffix[2]:''))*(suffix[3].toLowerCase()==='k'?1000:1000000);
    return Number.isSafeInteger(n) && n <= 9999999999 ? n : NaN;
  }
  if (!/^(?:£\s*)?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.00)?$/.test(text)) return NaN;
  const n=Number(text.replace(/[£,\s]/g,''));
  return Number.isSafeInteger(n) && n <= 9999999999 ? n : NaN;
}
export function calculate(a) {
  const amount=money(a.loan_amount), property=money(a.property_value);
  const noMortgage=a.first_charge_status==='No mortgage';
  const first=noMortgage?0:money(a.first_charge_balance);
  let arrears=money(a.first_charge_arrears_amount);
  if(noMortgage||a.arrears==='No') arrears=0;
  else if(a.arrears!=='Yes') arrears=Number.isFinite(arrears)&&arrears>0?arrears:null;
  let second=money(a.second_charge_balance);
  if(a.second_charges==='No') second=0;
  else if(a.second_charges!=='Yes') second=Number.isFinite(second)&&second>0?second:null;
  const legal=money(a.legal_buffer), contingency=money(a.contingency_buffer);
  const missing=[]; const known=x=>Number.isFinite(x);
  for(const [label,n] of [['Requested amount',amount],['Property value',property],['First-charge balance',first],['Mortgage arrears',arrears],['Second-charge balance',second],['Legal allowance',legal],['Contingency',contingency]])if(!known(n))missing.push(label);
  const replaces=a.charge_position==='First charge — replacing/clearing the current lender';
  const retains=a.charge_position==='Second charge — current mortgage stays in place'||a.charge_position==='Equitable charge / speed-loan route';
  if(!replaces&&!retains)missing.push('Charge position');
  let firstRedemption=null,retainedFirst=null;
  let treatment=a.arrears_included_in_balance;
  if((treatment==null||treatment==='') && Number.isFinite(arrears) && arrears>0) treatment='Balance excludes arrears';
  if(known(first)&&known(arrears)) {
    if(arrears===0){firstRedemption=replaces?first:0;retainedFirst=replaces?0:first;}
    else if(treatment==='Balance includes arrears'&&first>=arrears){firstRedemption=replaces?first:arrears;retainedFirst=replaces?0:first-arrears;}
    else if(treatment==='Balance excludes arrears'){firstRedemption=replaces?first+arrears:arrears;retainedFirst=replaces?0:first;}
    else missing.push(treatment==='Balance includes arrears'?'Arrears exceed the stated balance':'Whether the mortgage balance includes arrears');
  }
  const mandatory=(replaces||retains)&&known(firstRedemption)&&known(second)?firstRedemption+second:null;
  const add=a.redemption_structure==='Add on top of requested amount';
  const within=a.redemption_structure==='Deduct within requested amount';
  if(!add&&!within)missing.push('Redemption treatment');
  // Cash here is only the applicant's own subtraction: requested amount minus
  // the redemption they asked to deduct within that request. It is not a
  // priced advance, gross loan or LTV.
  const cash=(within&&replaces&&known(amount)&&known(mandatory))?amount-mandatory:null;
  const facility=null,ltv=null;
  return {amount,first,arrears,second,mandatory,legal,contingency,cash,facility,retainedFirst,ltv,missing:[...new Set(missing)]};
}
export function redemptionBreakdown(a) {
  const c = calculate(a || {});
  const replaces = a && a.charge_position === 'First charge — replacing/clearing the current lender';
  const includes = a && a.arrears_included_in_balance === 'Balance includes arrears';
  const items = [];
  if (Number.isFinite(c.second) && c.second > 0) {
    const name = String((a && (a.second_charge_lender || a.second_charge_provider)) || '').trim();
    items.push({ label: name && name.toLowerCase() !== 'other' ? `Second charge (${name})` : 'Second charge', amount: Math.round(c.second) });
  }
  if (Number.isFinite(c.arrears) && c.arrears > 0 && !(replaces && includes)) {
    items.push({ label: 'mortgage arrears', amount: Math.round(c.arrears) });
  }
  if (replaces && Number.isFinite(c.first) && c.first > 0) {
    items.unshift({ label: includes ? 'Mortgage balance (includes arrears)' : 'Mortgage balance', amount: Math.round(c.first) });
  }
  const total = Number.isFinite(c.mandatory) ? Math.round(c.mandatory) : null;
  return { items, total };
}
export function arrearsTreatmentVisible(a){
  if(!a||a.arrears==='No'||a.first_charge_status==='No mortgage')return false;
  if(money(a.first_charge_arrears_amount)===0)return false;
  return true;
}
const pounds=n=>Number.isFinite(n)?new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',maximumFractionDigits:0}).format(n):'To confirm';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function redemptionBlock(a,c){
  if(!Number.isFinite(c.mandatory)) return `<div class="fund-row"><span>Mandatory redemptions</span><strong>To confirm</strong></div>`;
  const replaces=a.charge_position==='First charge — replacing/clearing the current lender';
  const includes=a.arrears_included_in_balance==='Balance includes arrears';
  const lines=[];
  if(replaces && Number.isFinite(c.first) && c.first>0) lines.push([includes?'Outstanding mortgage balance (includes arrears)':'Outstanding mortgage balance (excluding arrears)',c.first]);
  if(Number.isFinite(c.arrears) && c.arrears>0 && !(replaces && includes)) lines.push(['Mortgage arrears',c.arrears]);
  if(Number.isFinite(c.second) && c.second>0){
    const name=String(a.second_charge_lender||a.second_charge_provider||'').trim();
    lines.push([name && name.toLowerCase()!=='other'?`Second-charge balance (${name})`:'Second-charge balance',c.second]);
  }
  const list=lines.map(([label,n])=>`<div class="fund-row"><span>${esc(label)}</span><strong>${pounds(n)}</strong></div>`).join('');
  const stays=!(replaces && Number.isFinite(c.first) && c.first>0);
  const explain=stays
    ? 'The first-charge balance is not in this subtotal, because that mortgage stays in place. Arrears and any second charge that must be cleared are included.'
    : (includes
      ? 'The first-charge balance is included in this subtotal. Arrears already sit inside that balance, so they are not added again.'
      : 'The first-charge balance is included in this subtotal because this loan replaces it. Arrears are listed separately and added, because they are not part of that balance.');
  const enjoy=stays && showMortgageStaysRateLine(a) ? ` ${MORTGAGE_STAYS_RATE_LINE}` : "";
  const add=a.redemption_structure==='Add on top of requested amount';
  const within=a.redemption_structure==='Deduct within requested amount';
  let result='';
  if(add && Number.isFinite(c.amount)) result=`<p><strong>Loan requested ${pounds(c.amount)} + mandatory redemptions ${pounds(c.mandatory)} = total facility requested ${pounds(c.amount+c.mandatory)}.</strong></p>`;
  else if(within && Number.isFinite(c.amount)){
    const net=c.amount-c.mandatory;
    result=net>=0?`<p><strong>Net funds after redemptions ${pounds(net)}.</strong></p>`:`<p>The redemptions are ${pounds(-net)} more than the amount requested.</p>`;
  }
  return `<div class="redemptions">${list}<div class="fund-row"><span>Mandatory redemptions</span><strong>${pounds(c.mandatory)}</strong></div><p>These must be cleared at completion.</p><p class="fund-note">${explain}${enjoy} Indicative only, and subject to confirmation. This is not a lender offer.</p>${result}</div>`;
}
function creditSummary(a){
  const bits=[];
  if(a.credit_profile) bits.push(`Credit profile: ${esc(a.credit_profile)}`);
  if(a.missed_payments) bits.push(`Missed payments: ${esc(a.missed_payments)}`);
  if(a.credit_events){
    let line=`Credit or insolvency: ${esc(a.credit_events)}`;
    if(a.credit_events==="Yes — I can give some details" && String(a.credit_events_details||'').trim()) line+=` — ${esc(String(a.credit_events_details).trim())}`;
    bits.push(line);
  }
  return bits.length?`<p>${bits.join('<br>')}</p>`:'';
}
export function renderScorecard(a){
 const c=calculate(a);const row=(label,n,cls='')=>`<div class="fund-row ${cls}"><span>${label}</span><strong>${pounds(n)}</strong></div>`;
 const basis=["Net funds I want to receive","Gross borrowing amount","Not sure — discuss on call"].includes(a.loan_basis)?a.loan_basis:"Not yet specified — we will confirm this with you";
 const treatment=arrearsTreatmentVisible(a)?`<p>Arrears treatment: ${esc(a.arrears_included_in_balance||'To confirm')}.</p>`:'';
 const cashHtml=!Number.isFinite(c.cash)?'':c.cash>=0?`${row('Estimated cash available',c.cash,'fund-emphasis')}<p class="fund-note">Estimated cash available is the amount you requested minus the first-charge redemption you asked to deduct within that request. It uses your declared figures only. It is not a lender offer.</p>`:`<p class="fund-note"><strong>Estimated cash available: £0.</strong> The redemption you asked to deduct is ${pounds(-c.cash)} more than the amount requested. This uses your declared figures only. It is not a lender offer.</p>`;
 const pending=Number.isFinite(c.cash)?`<div class="fund-pending"><strong>Lender terms still required</strong><p>The estimated cash available above is your requested amount minus the redemption you asked to deduct. It is not an available net advance, a gross loan or a loan-to-value. Lender options, fees, interest and deductions still have to be confirmed.</p></div>`:`<div class="fund-pending"><strong>Lender terms still required</strong><p>We have not calculated an available net advance, gross loan, cash release or loan-to-value from these figures. Actual eligible lender options from Placed or the broker portal, including their fees, interest and deductions, must be confirmed first.</p></div>`;
 return `<section class="fund-card" aria-label="Your declared funding requirements"><p class="eyebrow">YOUR DECLARED REQUIREMENTS</p><h2>Your figures, made clear</h2><p>There are no wrong answers. “Not sure” is welcome — we will work through anything outstanding together.</p>${row('Amount you requested',c.amount,'fund-emphasis')}<p>Request basis: <strong>${esc(basis)}</strong>.</p>${row('Mortgage balance you declared',c.first)}${row('Mortgage arrears you declared',c.arrears)}${treatment}${row('Second-charge balance you declared',c.second)}${redemptionBlock(a,c)}<p>Your redemption preference: <strong>${esc(a.redemption_structure||'To confirm')}</strong>.</p>${cashHtml}<p class="fund-note">This records your preference only; it does not establish how much a lender will advance or deduct. Redemption statements and charge treatment still need to be confirmed.</p>${/^not sure$/i.test(String(a.legal_buffer??"").trim())?'<div class="fund-row"><span>Your legal allowance choice</span><strong>Not sure, to confirm together</strong></div>':row('Your legal allowance choice',c.legal)}${row('Your contingency choice',c.contingency)}${pending}${c.missing.length?`<div class="fund-pending"><strong>We will confirm together</strong><ul>${c.missing.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}<p>Solicitor preference: <strong>${esc(a.panel_solicitor_opt_in||"To confirm")}</strong>.</p>${creditSummary(a)}<p class="fund-note">This is a record of your declared requirements, not a quote, available loan amount, eligibility decision or offer.</p></section>`;
}
