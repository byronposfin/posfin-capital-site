// Shared borrower-declared preview build-up. No lender eligibility or pricing claims.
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
  const first=a.first_charge_status==='No mortgage'?0:money(a.first_charge_balance);
  const arrears=a.first_charge_status==='No mortgage'||a.arrears==='No'?0:a.arrears==='Yes'?money(a.first_charge_arrears_amount):null;
  const second=a.second_charges==='No'?0:a.second_charges==='Yes'?money(a.second_charge_balance):null;
  const legal=money(a.legal_buffer), contingency=money(a.contingency_buffer);
  const missing=[]; const known=x=>Number.isFinite(x);
  for(const [label,n] of [['Requested amount',amount],['Property value',property],['First-charge balance',first],['Mortgage arrears',arrears],['Second-charge balance',second],['Legal allowance',legal],['Contingency',contingency]])if(!known(n))missing.push(label);
  const replaces=a.charge_position==='First charge — replacing/clearing the current lender';
  const retains=a.charge_position==='Second charge — current mortgage stays in place'||a.charge_position==='Equitable charge / speed-loan route';
  if(!replaces&&!retains)missing.push('Charge position');
  let firstRedemption=null,retainedFirst=null;
  const treatment=a.arrears_included_in_balance;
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
export function arrearsTreatmentVisible(a){
  if(!a||a.arrears==='No'||a.first_charge_status==='No mortgage')return false;
  if(money(a.first_charge_arrears_amount)===0)return false;
  return true;
}
const pounds=n=>Number.isFinite(n)?new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',maximumFractionDigits:0}).format(n):'To confirm';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderScorecard(a){
 const c=calculate(a);const row=(label,n,cls='')=>`<div class="fund-row ${cls}"><span>${label}</span><strong>${pounds(n)}</strong></div>`;
 const basis=["Net funds I want to receive","Gross borrowing amount","Not sure — discuss on call"].includes(a.loan_basis)?a.loan_basis:"Not yet specified — we will confirm this with you";
 const treatment=arrearsTreatmentVisible(a)?`<p>Arrears treatment: ${esc(a.arrears_included_in_balance||'To confirm')}.</p>`:'';
 const cashHtml=!Number.isFinite(c.cash)?'':c.cash>=0?`${row('Estimated cash available',c.cash,'fund-emphasis')}<p class="fund-note">Estimated cash available is the amount you requested minus the first-charge redemption you asked to deduct within that request. It uses your declared figures only. It is not a lender offer.</p>`:`<p class="fund-note"><strong>Estimated cash available: £0.</strong> The redemption you asked to deduct is ${pounds(-c.cash)} more than the amount requested. This uses your declared figures only. It is not a lender offer.</p>`;
 const pending=Number.isFinite(c.cash)?`<div class="fund-pending"><strong>Lender terms still required</strong><p>The estimated cash available above is your requested amount minus the redemption you asked to deduct. It is not an available net advance, a gross loan or a loan-to-value. Lender options, fees, interest and deductions still have to be confirmed.</p></div>`:`<div class="fund-pending"><strong>Lender terms still required</strong><p>We have not calculated an available net advance, gross loan, cash release or loan-to-value from these figures. Actual eligible lender options from Placed or the broker portal, including their fees, interest and deductions, must be confirmed first.</p></div>`;
 return `<section class="fund-card" aria-label="Your declared funding requirements"><p class="eyebrow">YOUR DECLARED REQUIREMENTS</p><h2>Your figures, made clear</h2><p>There are no wrong answers. “Not sure” is welcome — we will work through anything outstanding together.</p>${row('Amount you requested',c.amount,'fund-emphasis')}<p>Request basis: <strong>${esc(basis)}</strong>.</p>${row('Mortgage balance you declared',c.first)}${row('Mortgage arrears you declared',c.arrears)}${treatment}${row('Second-charge / restriction balance you declared',c.second)}${row('Declared redemptions subtotal — subject to confirmation',c.mandatory)}<p>Your redemption preference: <strong>${esc(a.redemption_structure||'To confirm')}</strong>.</p>${cashHtml}<p class="fund-note">This records your preference only; it does not establish how much a lender will advance or deduct. Redemption statements and charge treatment still need to be confirmed.</p>${/^not sure$/i.test(String(a.legal_buffer??"").trim())?'<div class="fund-row"><span>Your legal allowance choice</span><strong>Not sure, to confirm together</strong></div>':row('Your legal allowance choice',c.legal)}${row('Your contingency choice',c.contingency)}${pending}${c.missing.length?`<div class="fund-pending"><strong>We will confirm together</strong><ul>${c.missing.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}<p>Solicitor preference: <strong>${esc(a.panel_solicitor_opt_in||"To confirm")}</strong>.</p>${a.credit_events?`<p>Credit or insolvency: <strong>${esc(a.credit_events)}</strong>${a.credit_events==="Yes — I can give some details"&&String(a.credit_events_details||"").trim()?` — ${esc(String(a.credit_events_details).trim())}`:""}.</p>`:""}<p class="fund-note">This is a record of your declared requirements, not a quote, available loan amount, eligibility decision or offer.</p></section>`;
}
