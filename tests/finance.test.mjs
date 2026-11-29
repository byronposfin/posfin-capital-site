import test from 'node:test';import assert from 'node:assert/strict';
import {money,calculate,renderScorecard,MORTGAGE_STAYS_RATE_LINE,showMortgageStaysRateLine} from '../lib/ff-finance.js';import {validate,O,normaliseLegalBuffer,normaliseContingencyBuffer} from '../lib/ff-schema.js';import {areaToSqft} from '../lib/ff-choices.js';
const base={loan_amount:200000,property_value:700000,first_charge_balance:100000,arrears:'Yes',first_charge_arrears_amount:5000,arrears_included_in_balance:'Balance includes arrears',second_charges:'Yes',second_charge_balance:40000,charge_position:'Second charge — current mortgage stays in place',redemption_structure:'Add on top of requested amount',legal_buffer:'2000',contingency_buffer:'0'};
test('declared redemptions remain itemised, never derive available cash/gross/net/LTV',()=>{
 for(const loan_basis of ['Net funds I want to receive','Gross borrowing amount','Not sure — discuss on call',undefined])
 for(const redemption_structure of ['Add on top of requested amount','Deduct within requested amount']){
  const a={...base,loan_basis,redemption_structure,contingency_buffer:'5000'};const c=calculate(a);
  assert.equal(c.mandatory,45000);assert.equal(c.cash,null);assert.equal(c.facility,null);assert.equal(c.ltv,null);
  const html=renderScorecard(a);assert.match(html,/£200,000/);assert.match(html,/£45,000/);assert.match(html,/These must be cleared at completion/);assert.match(html,/first-charge balance is not in this subtotal/);assert.doesNotMatch(html,/continue to enjoy its rate/);assert.match(html,/What happens next/);assert.match(html,/We'll go to the market for your terms/);assert.doesNotMatch(html,/Placed|broker portal|Lender terms still required|We will confirm together/);
  assert.doesNotMatch(html,/£207,000|£252,000|Estimated cash|Estimated funding requirement|Indicative net LTV|%/);
  if(redemption_structure.startsWith('Add')) assert.match(html,/£200,000 \+ mandatory redemptions £45,000 = total facility requested £245,000/);
  else assert.match(html,/Net funds after redemptions £155,000/);
  if(loan_basis)assert.ok(html.includes(loan_basis));else assert.match(html,/Not yet specified/);
 }
});
test('request basis persists unchanged, unsupported lender terms are never inferred or trusted',()=>{
 for(const loan_basis of ['Net funds I want to receive','Gross borrowing amount','Not sure — discuss on call']){
  const clean=validate(JSON.parse(JSON.stringify({...base,loan_basis,gross_loan:207000,net_advance:155000})),false,false).clean;
  assert.equal(clean.loan_basis,loan_basis);assert.equal(clean.gross_loan,undefined);assert.equal(clean.net_advance,undefined);
  assert.equal(calculate(clean).cash,null);assert.equal(calculate(clean).facility,null);
 }
 assert.equal(validate(base,false,false).clean.loan_basis,undefined);
});
test('arrears inside/outside mortgage counted once, first mortgage replacement explicit',()=>{
 assert.equal(calculate({...base,arrears_included_in_balance:'Balance excludes arrears'}).retainedFirst,100000);
 let c=calculate({...base,charge_position:'First charge — replacing/clearing the current lender'});assert.equal(c.mandatory,140000);assert.equal(c.retainedFirst,0);
 c=calculate({...base,charge_position:'First charge — replacing/clearing the current lender',arrears_included_in_balance:'Balance excludes arrears'});assert.equal(c.mandatory,145000);
});
test('strict money: explicit zero, unknown, malformed and negative remain distinct',()=>{
 for(const v of [0,'0','£0','0.00'])assert.equal(money(v),0);
 for(const v of [null,undefined,'','TBC','Not sure'])assert.equal(money(v),null);
 for(const v of [-1,'-100','40-50k','1,2,3','1e3',Infinity,'£5,000.10'])assert.ok(Number.isNaN(money(v)),String(v));
 assert.equal(money('£40,000'),40000);
 for(const v of ['£200,000','200000','200k','£200k','200K','£ 200,000','£200\u00A0000'])assert.equal(money(v),200000,String(v));
 assert.equal(money('1.5m'),1500000);
});
test('unknown debts stay unresolved over validation + JSON + repeat; no false facility or LTV',()=>{
 for(const value of [null,'','Not sure','TBC']){
 const a={...base,second_charge_balance:value};let clean=validate(a,false,false).clean;clean=validate(JSON.parse(JSON.stringify(clean)),false,false).clean;
 assert.equal(clean.second_charge_balance,null);const c=calculate(clean);assert.equal(c.mandatory,null);assert.equal(c.facility,null);assert.equal(c.ltv,null);assert.match(renderScorecard(clean),/To confirm/);
 }
 assert.equal(calculate({...base,arrears_included_in_balance:'Not sure'}).ltv,null);
 assert.equal(calculate({...base,redemption_structure:'Not sure — discuss on call'}).cash,null);
});
test('confirmed no second charge clears stale debt; no arrears clears stale amount',()=>{
 const c=validate({...base,second_charges:'No',second_charge_balance:40000,second_charge_provider:'Stale',arrears:'No',first_charge_arrears_amount:5000},false,false).clean;
 assert.equal(c.second_charge_balance,0);assert.equal(c.second_charge_provider,undefined);assert.equal(c.first_charge_arrears_amount,0);
});
test('negative/range debt rejected, not silently converted; insufficient requested amount unresolved',()=>{
 for(const n of ['-5000','40000-50000'])assert.ok(validate({...base,second_charge_balance:n},false,false).errors.second_charge_balance);
 const c=calculate({...base,loan_amount:20000,redemption_structure:'Deduct within requested amount'});assert.equal(c.cash,null);assert.equal(c.facility,null);
});
test('no arrears hides treatment, and a first-charge redemption deducted within the request shows estimated cash',()=>{
 const none={loan_amount:150000,property_value:400000,first_charge_status:'Mortgage in place',first_charge_balance:100000,arrears:'No',first_charge_arrears_amount:0,arrears_included_in_balance:'Not sure',second_charges:'No',charge_position:'First charge — replacing/clearing the current lender',redemption_structure:'Deduct within requested amount',legal_buffer:'2000',contingency_buffer:'0'};
 assert.equal(calculate(none).cash,50000);
 const html=renderScorecard(none);
 assert.match(html,/Estimated cash available/);
 assert.match(html,/£50,000/);
 assert.doesNotMatch(html,/Arrears treatment/);
 assert.match(html,/not a quote, eligibility decision or offer/);
 assert.doesNotMatch(html,/not a lender offer/i);
 const kept={...none,redemption_structure:'Add on top of requested amount'};
 assert.equal(calculate(kept).cash,null);
 assert.doesNotMatch(renderScorecard(kept),/Estimated cash available/);
});
test('legal allowance is £0, £2,000, £4,000 or Not sure, and a saved £3,000 rounds up',()=>{
 assert.deepEqual(O.legal_buffer,['0','2000','4000','Not sure']);
 assert.equal(normaliseLegalBuffer('3000'),'4000');
 assert.equal(normaliseLegalBuffer('£3,000'),'4000');
 assert.equal(normaliseLegalBuffer(3000),'4000');
 assert.equal(validate({legal_buffer:'3000'},false,false).clean.legal_buffer,'4000');
 assert.equal(validate({legal_buffer:'2000'},false,false).clean.legal_buffer,'2000');
 assert.equal(validate({legal_buffer:'Not sure'},false,false).clean.legal_buffer,'Not sure');
 const zero=renderScorecard({...base,legal_buffer:'0',contingency_buffer:'0'});
 assert.match(zero,/What happens next/);
 assert.match(zero,/your legal allowance and any contingency/);
 assert.doesNotMatch(zero,/Your legal allowance choice|Your contingency choice/);
 const unsure=renderScorecard({...base,legal_buffer:'Not sure'});
 assert.doesNotMatch(unsure,/Not sure, to confirm together|Your legal allowance choice/);
});
test('contingency is £0, £5,000 or £10,000 and older amounts snap to the nearest',()=>{
 assert.deepEqual(O.contingency_buffer,['0','5000','10000']);
 assert.equal(normaliseContingencyBuffer('0'),'0');
 assert.equal(normaliseContingencyBuffer('£5,000'),'5000');
 assert.equal(normaliseContingencyBuffer(10000),'10000');
 assert.equal(normaliseContingencyBuffer(2000),'0');
 assert.equal(normaliseContingencyBuffer(2500),'5000');
 assert.equal(normaliseContingencyBuffer(7000),'5000');
 assert.equal(normaliseContingencyBuffer(7500),'10000');
 assert.equal(normaliseContingencyBuffer('Not sure'),'');
 assert.equal(validate({contingency_buffer:'7500'},false,false).clean.contingency_buffer,'10000');
 assert.equal(validate({contingency_buffer:'Not sure'},false,false).clean.contingency_buffer,undefined);
 const html=renderScorecard({...base,contingency_buffer:'5000',loan_amount:200000});
 assert.match(html,/any contingency with you before anything is agreed/);
 assert.doesNotMatch(html,/Your contingency choice/);
 assert.doesNotMatch(html,/interest rate|\b90\s+days\b/i);
});
test('enforcement keeps arrears, and a balance that already includes them is not added twice',()=>{
 const replacing={...base,charge_position:'First charge — replacing/clearing the current lender',redemption_structure:'Add on top of requested amount'};
 for(const first_charge_status of ['In arrears','Enforcement, receivers or repossession action']){
  const kept=validate({...replacing,first_charge_status},false,false).clean;
  assert.equal(kept.arrears,'Yes');
  assert.equal(kept.first_charge_arrears_amount,5000);
  assert.equal(kept.arrears_included_in_balance,'Balance includes arrears');
  assert.equal(calculate(kept).mandatory,140000);
  const fresh=validate({...replacing,first_charge_status,arrears_included_in_balance:undefined},false,false).clean;
  assert.equal(fresh.arrears_included_in_balance,'Balance excludes arrears');
  assert.equal(calculate(fresh).mandatory,145000);
 }
});
test('a decimal floor area is rounded instead of having the point removed',()=>{
 assert.equal(areaToSqft('110.5','sqm'),1189);
 assert.equal(areaToSqft('1,200.4','sqft'),1200);
 assert.ok(Number.isNaN(areaToSqft('110.5.1','sqm')));
 assert.equal(areaToSqft('','sqft'),null);
});
test('the stays-in-place rate line is one constant and only for an active mortgage',()=>{
  assert.equal(MORTGAGE_STAYS_RATE_LINE, 'That means you keep your existing mortgage and continue to enjoy its rate.');
  assert.doesNotMatch(MORTGAGE_STAYS_RATE_LINE, /£|cheaper|%/i);
  const stay={...base, property_first_charge_status:'Current mortgage in term', first_charge_status:'Up to date'};
  assert.equal(showMortgageStaysRateLine(stay), true);
  assert.match(renderScorecard(stay), new RegExp(MORTGAGE_STAYS_RATE_LINE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  for (const property_first_charge_status of ['Mortgage expiring within 3 months','Mortgage expiring within 6 months']) {
    assert.match(renderScorecard({...stay, property_first_charge_status}), /continue to enjoy its rate/);
  }
  assert.equal(showMortgageStaysRateLine({}), false);
  assert.equal(showMortgageStaysRateLine({...stay, property_first_charge_status:''}), false);
  assert.doesNotMatch(renderScorecard({...base, property_first_charge_status:''}), /continue to enjoy its rate/);
  assert.equal(showMortgageStaysRateLine({...stay, property_first_charge_status:'Mortgage expired'}), false);
  assert.doesNotMatch(renderScorecard({...stay, property_first_charge_status:'Mortgage expired'}), /continue to enjoy its rate/);
  assert.equal(showMortgageStaysRateLine({...stay, first_charge_status:'No mortgage'}), false);
  assert.doesNotMatch(renderScorecard({...stay, first_charge_status:'No mortgage'}), /continue to enjoy its rate/);
  const replacing={...stay, charge_position:'First charge — replacing/clearing the current lender'};
  assert.doesNotMatch(renderScorecard(replacing), /continue to enjoy its rate/);
});
test('explicit no mortgage supersedes stale arrears consistently with persisted normalisation',()=>{
 const a={...base,first_charge_status:'No mortgage',second_charges:'No'};
 assert.deepEqual(calculate(a),calculate(validate(a,false,false).clean));assert.equal(calculate(a).mandatory,0);
 assert.match(renderScorecard(a),/What happens next/);assert.doesNotMatch(renderScorecard(a),/Estimated funding requirement|Indicative facility|Your legal allowance choice/);
});
