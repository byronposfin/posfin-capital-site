import test from 'node:test';import assert from 'node:assert/strict';import {validate} from '../lib/ff-schema.js';import {assetLiabilitySeed} from '../lib/ff-properties.js';
test('Portfolio count differs from securities; extra lenders and debt survive normalization and resume',()=>{
 const input={total_properties_owned:'8',security_address:'Primary synthetic',security_postcode:'sw1a1aa',property_value:'£700,000',first_charge_lender:'Primary Test Bank',first_charge_balance:'£200,000',additional_properties:[{property_id:'synthetic-secondary',address:'Synthetic additional property',postcode:'sw6 5aa',property_value:'£500,000',first_charge_status:'Mortgage in place',first_charge_lender:'Test Bank Two',first_charge_balance:'£100,000',arrears:'Yes',first_charge_arrears_amount:'£5,000',arrears_included_in_balance:'Balance includes arrears',has_second_charges:'Yes',second_charges:[{lender:'Test Charge One',balance:'£25,000'},{lender:'Test Charge Two',balance:'Not sure'}],restrictions:'Not sure'}]};
 let a=validate(input,false,true);assert.deepEqual(a.errors,{});a=validate(JSON.parse(JSON.stringify(a.clean)),false,true);assert.equal(a.clean.total_properties_owned,8);assert.equal(a.clean.additional_properties.length,1);assert.equal(a.clean.additional_properties[0].second_charges[0].balance,25000);assert.equal(a.clean.additional_properties[0].second_charges[1].balance,null);assert.equal(a.clean.additional_properties[0].postcode,'SW6 5AA');
 const seed=assetLiabilitySeed(a.clean);assert.equal(seed.properties.length,2);assert.equal(seed.properties[0].first_charge_lender,'Primary Test Bank');assert.equal(seed.properties[1].first_charge_lender,'Test Bank Two');assert.match(seed.scope,/not the complete portfolio/);
});
test('Zero added properties default; hidden debt clears without fabricating unknown debt as zero',()=>{
 assert.deepEqual(validate({},false,true).clean.additional_properties,[]);
 const base={address:'Test',postcode:'SW1A 1AA',first_charge_status:'No mortgage',first_charge_lender:'stale',first_charge_balance:'-500',arrears:'Yes',has_second_charges:'No',second_charges:[{lender:'stale',balance:1000}]};
 const a=validate({additional_properties:[base]},false,true);assert.deepEqual(a.errors,{});assert.equal(a.clean.additional_properties[0].first_charge_balance,0);assert.equal(a.clean.additional_properties[0].first_charge_lender,undefined);assert.deepEqual(a.clean.additional_properties[0].second_charges,[]);
 assert.ok(validate({additional_properties:[{...base,first_charge_status:'Mortgage in place'}]},false,true).errors.additional_properties);
 assert.equal(validate({additional_properties:[{...base,first_charge_status:'Not sure',first_charge_balance:'Not sure'}]},false,true).clean.additional_properties[0].first_charge_balance,null);
});
test('a single additional property keeps a filled first charge and names the missing further charge',()=>{
 const saved={total_properties_owned:1,security_address:'1 Primary Road',security_postcode:'SW1A 1AA',property_value:700000,first_charge_lender:'PRIMARY',first_charge_balance:100000,additional_properties:[{property_id:'security-draft-1337',address:'1 High Street',postcode:'SW1A 1AA',property_value:500000,first_charge_status:'Mortgage in place',first_charge_lender:'Hsbc',first_charge_balance:200000,arrears:'Yes',first_charge_arrears_amount:null,arrears_included_in_balance:'Balance excludes arrears',has_second_charges:'Yes',restrictions:'Yes',second_charges:[]}]};
 const loose=validate(saved,false,false);
 assert.equal(loose.errors.additional_properties,undefined);
 assert.deepEqual(loose.clean.additional_properties[0],saved.additional_properties[0]);
 const again=validate(JSON.parse(JSON.stringify(loose.clean)),false,false);
 assert.deepEqual(again.clean.additional_properties[0],saved.additional_properties[0]);
 const strict=validate(saved,true,false);
 assert.equal(strict.clean.additional_properties[0].first_charge_lender,'Hsbc');
 assert.equal(strict.clean.additional_properties[0].first_charge_balance,200000);
 assert.equal(strict.clean.additional_properties[0].property_id,'security-draft-1337');
 assert.match(strict.errors.prop_0_has_second_charges,/Additional property 1/);
 assert.match(strict.errors.prop_0_has_second_charges,/second or further secured charges/);
 assert.doesNotMatch(JSON.stringify(strict.errors),/Property 2/);
 assert.equal(strict.errors.prop_0_first_charge_arrears_amount,undefined);
 assert.match(strict.errors.prop_0_restriction_details,/restriction or encumbrance/);
 const blank=validate({additional_properties:[{address:'1 High Street',postcode:'SW1A 1AA',first_charge_status:'Mortgage in place',first_charge_lender:'Hsbc',first_charge_balance:'£200,000',arrears:'Yes',first_charge_arrears_amount:'',arrears_included_in_balance:'Balance excludes arrears',has_second_charges:'No',restrictions:'No'}]},true,false);
 assert.match(blank.errors.prop_0_first_charge_arrears_amount,/arrears amount/);
 assert.equal(strict.errors.prop_0_first_charge_balance,undefined);
 assert.equal(strict.errors.prop_0_first_charge_lender,undefined);
});
test('saved Not sure arrears and charge balances stay valid after a draft round trip',()=>{
 const typed={additional_properties:[{address:'1 High Street',postcode:'SW1A 1AA',property_value:'£500,000',first_charge_status:'Mortgage in place',first_charge_lender:'Hsbc',first_charge_balance:'£200,000',arrears:'Yes',first_charge_arrears_amount:'Not sure',arrears_included_in_balance:'Balance excludes arrears',has_second_charges:'Yes',second_charges:[{lender:'Other Bank',balance:'Not sure'}],restrictions:'No'}]};
 const saved=validate(typed,false,false);
 assert.equal(saved.errors.additional_properties,undefined);
 assert.equal(saved.clean.additional_properties[0].first_charge_balance,200000);
 assert.equal(saved.clean.additional_properties[0].first_charge_arrears_amount,null);
 assert.equal(saved.clean.additional_properties[0].second_charges[0].balance,null);
 const again=validate(JSON.parse(JSON.stringify(saved.clean)),true,false);
 assert.equal(again.errors.additional_properties,undefined);
 assert.equal(again.errors.prop_0_first_charge_arrears_amount,undefined);
 assert.equal(again.errors.prop_0_charge_0_balance,undefined);
 assert.equal(again.clean.additional_properties[0].first_charge_lender,'Hsbc');
 assert.equal(again.clean.additional_properties[0].property_id,saved.clean.additional_properties[0].property_id);
});
test('first charge pounds, digits and 200k pass once the further charge and arrears are filled',()=>{
 for(const balance of ['£200,000','200000','200k','£200k','200K']){
  const a=validate({additional_properties:[{address:'1 High Street',postcode:'sw1a 1aa',property_value:'£500,000',first_charge_status:'Mortgage in place',first_charge_lender:'Hsbc',first_charge_balance:balance,arrears:'Yes',first_charge_arrears_amount:'Not sure',arrears_included_in_balance:'Balance excludes arrears',has_second_charges:'Yes',second_charges:[{lender:'Second Lender',balance:'£50,000'}],restrictions:'No'}]},true,false);
  assert.equal(a.errors.additional_properties,undefined,balance);
  assert.equal(a.errors.prop_0_first_charge_balance,undefined,balance);
  assert.equal(a.clean.additional_properties[0].first_charge_balance,200000,balance);
  assert.equal(a.clean.additional_properties[0].first_charge_lender,'Hsbc');
  assert.equal(a.clean.additional_properties[0].postcode,'SW1A 1AA');
 }
});
test('blank additional properties opened by the portfolio count do not block continue',()=>{
 const a=validate({total_properties_owned:'3',security_address:'1 Primary Road',security_postcode:'SW1A 1AA',additional_properties:[{property_id:'security-blank'},{property_id:'security-filled',address:'1 High Street',postcode:'SW1A 1AA'}]},true,false);
 assert.equal(a.errors.additional_properties,undefined);
 assert.equal(a.clean.additional_properties.length,1);
 assert.equal(a.clean.additional_properties[0].address,'1 High Street');
 assert.equal(a.clean.total_properties_owned,3);
});
