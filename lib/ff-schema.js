import {isLand,validateLand} from './ff-land.js';
import { dobError, ukMobileError } from './ff-uk.js';
import { normaliseProperties } from "./ff-properties.js";
import { BRANCH_FIELDS, cleanBranches, resolveRoute } from "./ff-routing.js";
import { money } from "./ff-finance.js";
import { EXIT_OPTIONS, EXIT_OTHER, CHARGE_STATUS, mapChargeStatus, exitEvidence, isRegulatedEnquiry, SQFT_PER_SQM } from "./ff-choices.js";
import { applyFrontRunnerSave, DISCUSSED_WITH_OPTIONS, FRONT_RUNNER_CHOICE, LEGACY_SOLICITOR, SOLICITOR_OPTIONS } from "./ff-front-runner.js";
// Banks only. More names are added by editing this list. Not councils, HMRC, LLPs or law firms.
export const SECOND_CHARGE_LENDER_OPTIONS = [
  "Barclays",
  "HSBC UK",
  "Lloyds Bank",
  "Halifax",
  "NatWest",
  "Royal Bank of Scotland",
  "Santander UK",
  "Nationwide",
  "TSB",
  "Metro Bank",
  "Virgin Money",
  "The Co-operative Bank",
  "Other bank",
];
// Fact-find field schema (ES module, shared by browser and /api/factfind). Option lists follow the canonical fact find (FACTFIND_UI_STANDARD_v001).
const O = {
  ownership: ["Personal name — sole owner","Joint with spouse or partner","Company","Other"],
  asset_type: ["Residential","Land","Agricultural Land","Air Space Commercial","Air Space Residential","Assisted Living","Barn Conversion","Caravan Park","Care Home","Church Conversion","Farm","Football Stadium","General Commercial","Golf Course","HMO","Hotel","Industrial","Land with No Planning","Land with Planning","Leisure","Leisure Pier","Mixed-Use","Office","PBSA","Petrol Stations","Place of Worship","Pubs and Bars","Restaurants","Retail","Retail Park"],
  residential_type: ["House","Flat","Bungalow","Maisonette","Other"],
  charge_position: ["First charge — replacing/clearing the current lender","Second charge — current mortgage stays in place","Equitable charge / speed-loan route","Not sure — please advise"],
  loan_basis: ["Net funds I want to receive","Gross borrowing amount","Not sure — discuss on call"],
  purpose: ["Property purchase","Auction purchase","Chain break","Refurbishment / works only","Refinance / repay existing lender","Development finance / build costs","Development exit","Business / working capital","Acquisition finance — larger / corporate transaction","HMRC / tax pressure","Other / not sure"],
  timescale: ["As soon as possible","Within 2 weeks","Within a month","Flexible — no immediate pressure"],
  yns: ["No","Yes","Not sure"],
  first_charge_status: CHARGE_STATUS,
  exit_plan: EXIT_OPTIONS,
  bathrooms: ["1","2","3","4","5+"],
  reception_rooms: ["0","1","2","3","4+"],
  garden: ["None","Front","Rear","Front and rear","Large"],
  parking: ["None","On-street","Driveway"],
  parking_spaces: ["1","2","3","4+"],
  restrictions: ["Not sure","No","Yes"],
  credit_profile: ["Excellent — clean credit history","Good — minor historic issues only","Average — some defaults or CCJs over 3 years ago","Poor / adverse — recent defaults, CCJs or bankruptcy","Not sure"],
  credit_events: ["None — current or previous","Yes — I can give some details","Not sure — discuss on the call"],
  missed_payments: ["None","One","Two or more","No mortgage during this period","Not sure"],
  arrears_included_in_balance: ["Balance includes arrears","Balance excludes arrears","Not sure"],
  redemption_structure: ["Add on top of requested amount","Deduct within requested amount","Not sure — discuss on call"],
  legal_buffer: ["0","2000","4000","Not sure"],
  contingency_buffer: ["0","5000","10000"],
  panel_solicitor_opt_in: ["Use the Posfin panel solicitor","Use my own solicitor","Not sure — discuss on call"],
  contact_pref: ["Any time","Business hours (9am – 6pm)","Evenings (after 6pm)","Weekends"],
  property_experience: ["This would be my first","1 property","2–5 properties","6–10 properties","More than 10"],
  bedrooms: ["Studio","1","2","3","4","5","6+"],
  rental_status: ["Not let","Let"],
  // Property-step charge status. Distinct from first_charge_status on existing borrowing.
  property_first_charge_status: ["Mortgage Expired","Mortgage Expiring Within Three Months","Mortgage Expiring Within Six Months"],
  property_second_charge_lender: SECOND_CHARGE_LENDER_OPTIONS,
  // Distinct from the land-journey tenure key, which cleanBranches removes for residential security.
  property_tenure: ["Freehold","Leasehold"],
  front_runner: FRONT_RUNNER_CHOICE,
  solicitor_option: SOLICITOR_OPTIONS,
  discussed_with: DISCUSSED_WITH_OPTIONS,
};
// type: text|email|tel|postcode|money|select|textarea|bool ; req = required on submit
const FIELDS = {
  full_name:{t:"text",max:100,req:1,step:1}, phone:{t:"tel",max:22,req:1,step:1}, email:{t:"email",max:120,req:1,step:1},
  applicant_dob:{t:"date",req:1,step:1}, applicant_2_dob:{t:"date",step:1},
  property_experience:{t:"select",o:O.property_experience,req:1,step:1},
  ownership:{t:"select",o:O.ownership,req:1,step:1}, company_name:{t:"text",max:120,step:1},
  asset_type:{t:"select",o:O.asset_type,req:1,step:2}, residential_type:{t:"select",o:O.residential_type,step:2},
  security_address:{t:"text",max:160,step:2}, security_postcode:{t:"postcode",max:10,req:1,step:2}, property_value:{t:"money",req:1,step:2},
  bedrooms:{t:"select",o:O.bedrooms,req:1,step:2},
  bathrooms:{t:"select",o:O.bathrooms,step:2}, reception_rooms:{t:"select",o:O.reception_rooms,step:2},
  garden:{t:"select",o:O.garden,step:2}, parking:{t:"select",o:O.parking,step:2}, parking_spaces:{t:"select",o:O.parking_spaces,step:2},
  square_footage:{t:"text",max:12,step:2}, floor_area_unit_entered:{t:"text",max:4,step:2},
  rental_status:{t:"select",o:O.rental_status,req:1,step:2}, rental_income_monthly:{t:"money",step:2},
  property_first_charge_status:{t:"select",o:O.property_first_charge_status,step:2},
  property_second_charge_lender:{t:"select",o:O.property_second_charge_lender,step:2},
  property_tenure:{t:"select",o:O.property_tenure,step:2}, lease_years_remaining:{t:"text",max:3,step:2},
  epc_rating:{t:"text",max:16,step:2}, epc_certificate_number:{t:"text",max:40,step:2}, epc_registration_date:{t:"text",max:10,step:2},
  epc_floor_area_m2:{t:"text",max:12,step:2}, epc_habitable_rooms:{t:"text",max:4,step:2}, epc_lookup_status:{t:"text",max:40,step:2},
  loan_amount:{t:"money",req:1,step:3}, loan_basis:{t:"select",o:O.loan_basis,step:3}, purpose:{t:"select",o:O.purpose,req:1,step:3}, timescale:{t:"select",o:O.timescale,req:1,step:3},
  charge_position:{t:"select",o:O.charge_position,req:1,step:3}, exit_plan:{t:"select",o:O.exit_plan,req:1,step:3}, exit_plan_other:{t:"textarea",max:500,step:3}, exit_evidence_required:{t:"text",max:16,step:3},
  first_charge_lender:{t:"text",max:80,step:4}, first_charge_lender_other:{t:"text",max:80,step:4}, first_charge_balance:{t:"money",step:4}, arrears:{t:"select",o:O.yns,step:4},
  second_charges:{t:"select",o:O.yns,step:4}, first_charge_status:{t:"select",o:O.first_charge_status,req:1,step:4}, restrictions:{t:"select",o:O.restrictions,step:4},
  restriction_details:{t:"textarea",max:500,step:4},
  second_charge_lender:{t:"text",max:100,step:4}, second_charge_lender_other:{t:"text",max:100,step:4},
  credit_profile:{t:"select",o:O.credit_profile,req:1,step:5}, credit_events:{t:"select",o:O.credit_events,req:1,step:5}, credit_events_details:{t:"textarea",max:1000,step:5}, missed_payments:{t:"select",o:O.missed_payments,step:5},
  contact_pref:{t:"select",o:O.contact_pref,step:5}, notes:{t:"textarea",max:1000,step:5}, ai_call_consent:{t:"bool",req:1,step:5}, contact_consent:{t:"bool",req:1,step:5},
  first_charge_arrears_amount:{t:"money",step:4}, second_charge_balance:{t:"money",step:4}, second_charge_provider:{t:"text",max:100,step:4},
  arrears_included_in_balance:{t:"select",o:O.arrears_included_in_balance,step:4},
  redemption_structure:{t:"select",o:O.redemption_structure,req:1,step:4},
  legal_buffer:{t:"select",o:O.legal_buffer,req:1,step:5}, contingency_buffer:{t:"select",o:O.contingency_buffer,req:1,step:5},
  panel_solicitor_opt_in:{t:"select",o:O.panel_solicitor_opt_in,req:1,step:5},
  front_runner:{t:"select",o:O.front_runner,step:5},
  front_runner_amount:{t:"text",max:14,step:5}, front_runner_ltv:{t:"text",max:12,step:5}, front_runner_gross:{t:"money",step:5},
  front_runner_redemptions:{t:"money",step:5}, legal_allowance:{t:"money",step:5}, contingency:{t:"money",step:5},
  solicitor_option:{t:"select",o:O.solicitor_option,step:5},
  declared:{t:"bool",step:5}, declared_at:{t:"text",max:40,step:5},
  discussed_with:{t:"select",o:O.discussed_with,step:5}, internal_note:{t:"textarea",max:500,step:5},
  front_runner_product:{t:"text",max:80,step:5},
  test_mode_ack:{t:"bool",req:"test",step:1} // required only when the backend is the preview/test database
};
for(const f of BRANCH_FIELDS){
  FIELDS[f.key]={t:f.type,o:f.options,max:f.type==='textarea'?500:160,step:2};
  if(f.options)O[f.key]=f.options;
}
const RX = { email:/^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$/, postcode:/^[A-Za-z]{1,2}[0-9][A-Za-z0-9]? ?[0-9][A-Za-z]{2}$/ };
const MSG = { email:"Valid email required", postcode:"Valid UK postcode required", money:"Whole pounds only", select:"Please select an option", req:"Required" };
// Historical route labels have one canonical meaning; unknown labels remain invalid/editable.
function normalisePurpose(value){
 const s=String(value??'').trim();
 if(['acquisition finance','acquisition_finance'].includes(s.toLowerCase()))return 'Acquisition finance — larger / corporate transaction';
 return s;
}
// A saved £3,000 legal allowance is no longer offered. Round it up to £4,000.
export function normaliseLegalBuffer(value){
 if(money(value)===3000)return "4000";
 return String(value??"").replace(/[\u0000-\u001f]/g," ").trim();
}
// Older contingency answers snap to the nearest of £0, £5,000 and £10,000.
// A tie goes to the higher amount. Not sure and other non-amounts stay blank.
export function normaliseContingencyBuffer(value){
 const n=money(value);
 if(!Number.isFinite(n)||n<0)return "";
 const options=[0,5000,10000];
 let best=options[0],bestDist=Math.abs(n-best);
 for(const opt of options){
  const dist=Math.abs(n-opt);
  if(dist<bestDist||(dist===bestDist&&opt>best)){best=opt;bestDist=dist;}
 }
 return String(best);
}
// Returns {clean, errors}. strict=true applies required + format checks (submit).
function validate(input, strict, testMode){
  let clean = {}; const errors = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return { clean, errors:{_:"bad_input"} };
  if(isLand(input))return validateLand(input,strict,testMode);
  input=cleanBranches({...input,purpose:normalisePurpose(input.purpose ?? input.loanPurpose ?? input.loan_purpose)});
  if(input.first_charge_status!=null && String(input.first_charge_status).trim()!==""){
    const mapped=mapChargeStatus(input.first_charge_status);
    if(mapped) input.first_charge_status=mapped; else delete input.first_charge_status;
  }
  const secondPreview=money(input.second_charge_balance);
  if(Number.isFinite(secondPreview)&&secondPreview>0 && input.second_charges!=="No" && input.second_charges!=="Yes") input.second_charges="Yes";
  for (const [k,v] of Object.entries(input)) {
    const f = FIELDS[k]; if (!f) continue; // drop unknown keys
    if (f.t === "bool") { clean[k] = v === true; continue; }
    if (f.t === "money") {
      const n=money(v);
      if(Number.isNaN(n)){errors[k]="Enter whole pounds, or Not sure. Negative amounts and ranges cannot be used.";continue;}
      if(k==="loan_amount" && strict && (!Number.isFinite(n) || n<=0)){errors[k]="Enter an amount greater than zero.";continue;}
      if(k==="loan_amount" && Number.isFinite(n) && n>100000000){errors[k]="Enter an amount up to £100,000,000.";continue;}
      clean[k]=n; continue;
    }
    let s = String(v ?? "").replace(/[\u0000-\u001f]/g," ").trim().slice(0, f.max || 200);
    if (k === "solicitor_option" && LEGACY_SOLICITOR[s]) s = LEGACY_SOLICITOR[s];
    if(k==="legal_buffer")s=normaliseLegalBuffer(v);
    if(k==="contingency_buffer"){s=normaliseContingencyBuffer(v);if(!s)continue;}
    if(k==="lease_years_remaining"){
      if(!String(v??"").trim()) continue;
      const n=Number(String(v).replace(/[,\s]/g,""));
      if(!Number.isInteger(n)||n<0||n>999){errors[k]="Enter the years remaining as a whole number.";continue;}
      clean[k]=n; continue;
    }
    if(k==="front_runner_amount"){ const n=money(v); if(Number.isFinite(n)) clean[k]=n; continue; }
    if(k==="front_runner_ltv"||k==="front_runner_gross") continue;
    if(k==="square_footage"){
      if(!String(v??"").trim()) continue;
      const n=Number(String(v??"").replace(/[£,\s]/g,""));
      if(!Number.isInteger(n)){errors[k]="Enter a whole number.";continue;}
      const unit=String(input.floor_area_unit_entered||"sqft")==="sqm"?"sqm":"sqft";
      const min=unit==="sqm"?Math.round(10*SQFT_PER_SQM):100;
      const max=unit==="sqm"?Math.round(9300*SQFT_PER_SQM):100000;
      if(n<min||n>max){errors[k]=unit==="sqm"?"Enter a floor area from 10 to 9,300 m².":"Enter a floor area from 100 to 100,000 sq ft.";continue;}
      clean[k]=n; if(!clean.floor_area_unit_entered) clean.floor_area_unit_entered=unit; continue;
    }
    if (!s) continue;
    if(f.t==='postcode'){s=s.toUpperCase().replace(/\s/g,'');if(RX.postcode.test(s))s=s.slice(0,-3)+' '+s.slice(-3);}
    if (f.t === "date") { const dobErr=dobError(s); if(dobErr){errors[k]=dobErr;continue;} clean[k]=s; continue; }
    if (f.t === "tel") { if(strict){ const phoneErr=ukMobileError(s); if(phoneErr){errors[k]=phoneErr;continue;} } clean[k]=s; continue; }
    if (f.t === "select" && !f.o.includes(s)) { if(k==="exit_plan"){clean[k]=s;continue;} errors[k] = MSG.select; continue; }
    if (strict && RX[f.t] && !RX[f.t].test(s)) { errors[k] = MSG[f.t]; continue; }
    clean[k] = s;
  }
  if (clean.ownership !== "Joint with spouse or partner") { delete clean.applicant_2_dob; delete errors.applicant_2_dob; }
  if (clean.rental_status !== "Let") { delete clean.rental_income_monthly; delete errors.rental_income_monthly; }
  if (clean.property_tenure !== "Leasehold") { delete clean.lease_years_remaining; delete errors.lease_years_remaining; }
  else if (strict && !Number.isInteger(clean.lease_years_remaining)) errors.lease_years_remaining = "Enter the years remaining as a whole number.";
  if (clean.arrears === "No") { clean.first_charge_arrears_amount=0; delete clean.arrears_included_in_balance; delete errors.first_charge_arrears_amount; }
  if (clean.second_charges === "No") { clean.second_charge_balance=0; delete clean.second_charge_provider; delete errors.second_charge_balance; }
  if (clean.first_charge_status === "No mortgage") { clean.first_charge_balance=0; clean.arrears="No"; clean.first_charge_arrears_amount=0; delete errors.first_charge_balance; delete errors.first_charge_arrears_amount; }
  if (clean.credit_events !== "Yes — I can give some details") { delete clean.credit_events_details; delete errors.credit_events_details; }
  else if (strict && !clean.credit_events_details) errors.credit_events_details = "Please tell us briefly what happened and when.";
  if (clean.exit_plan && !O.exit_plan.includes(clean.exit_plan)) {
    const legacy=clean.exit_plan;
    clean.exit_plan=EXIT_OTHER;
    if(!clean.exit_plan_other) clean.exit_plan_other=legacy;
    delete errors.exit_plan;
  }
  if (clean.exit_plan !== EXIT_OTHER) { delete clean.exit_plan_other; delete errors.exit_plan_other; }
  else if (strict && !clean.exit_plan_other) errors.exit_plan_other = "Please describe how the loan will be repaid.";
  const regulated=isRegulatedEnquiry(input);
  const evidence=exitEvidence(clean.exit_plan, regulated);
  if(evidence) clean.exit_evidence_required=evidence; else delete clean.exit_evidence_required;
  if (clean.parking !== "Driveway") { delete clean.parking_spaces; delete errors.parking_spaces; }
  const status=clean.first_charge_status;
  if (status === "No mortgage") {
    delete clean.first_charge_lender; delete clean.first_charge_lender_other;
    clean.first_charge_balance=0; clean.arrears="No"; clean.first_charge_arrears_amount=0;
    delete clean.arrears_included_in_balance;
    delete errors.first_charge_lender; delete errors.first_charge_lender_other; delete errors.first_charge_balance; delete errors.first_charge_arrears_amount;
  } else if (status === "In arrears" || status === "Enforcement, receivers or repossession action") {
    clean.arrears="Yes";
    if (clean.arrears_included_in_balance !== "Balance includes arrears") clean.arrears_included_in_balance="Balance excludes arrears";
    if (strict && !(Number.isFinite(clean.first_charge_arrears_amount) && clean.first_charge_arrears_amount>0)) errors.first_charge_arrears_amount="Enter the arrears in whole pounds.";
    if (strict && !clean.first_charge_lender) errors.first_charge_lender=MSG.req;
  } else if (status) {
    clean.arrears="No"; clean.first_charge_arrears_amount=0; delete clean.arrears_included_in_balance; delete errors.first_charge_arrears_amount;
    if (strict && !clean.first_charge_lender) errors.first_charge_lender=MSG.req;
  }
  if (clean.first_charge_lender==="Other") {
    if (strict && !clean.first_charge_lender_other) errors.first_charge_lender_other="Enter the lender name.";
  } else delete clean.first_charge_lender_other;
  if (clean.second_charges === "Yes") {
    if (clean.second_charge_provider==="Other" && clean.second_charge_lender_other) clean.second_charge_provider=clean.second_charge_lender_other;
    if (clean.second_charge_provider) clean.second_charge_lender=clean.second_charge_provider;
    if (strict && !clean.second_charge_provider) errors.second_charge_provider=MSG.req;
    if (strict && !Number.isFinite(clean.second_charge_balance)) errors.second_charge_balance="Enter the second-charge balance in whole pounds.";
    if (clean.second_charge_provider==="Other" && strict && !clean.second_charge_lender_other) errors.second_charge_lender_other="Enter the lender name.";
  } else if (clean.second_charges === "No") {
    clean.second_charge_balance=0;
    delete clean.second_charge_provider; delete clean.second_charge_lender; delete clean.second_charge_lender_other;
    delete errors.second_charge_balance; delete errors.second_charge_provider; delete errors.second_charge_lender_other;
  } else if (strict) errors.second_charges=MSG.req;
  if (clean.restrictions === "Yes") {
    if (strict && !clean.restriction_details) errors.restriction_details="Describe the restriction.";
  } else if (clean.restrictions === "No") {
    delete clean.restriction_details; delete errors.restriction_details;
  } else if (strict) errors.restrictions=MSG.req;
  if (strict) {
    for (const [k,f] of Object.entries(FIELDS)) {
      if (f.req && (f.req !== "test" || testMode) && !errors[k] && (clean[k] === undefined || clean[k] === "" || clean[k] === false)) errors[k] = MSG.req;
    }
    if (clean.ownership === "Company" && !clean.company_name) errors.company_name = "Company name required";
    if (clean.ownership === "Joint with spouse or partner" && !clean.applicant_2_dob) errors.applicant_2_dob = MSG.req;
    if (clean.rental_status === "Let" && !Number.isFinite(clean.rental_income_monthly)) errors.rental_income_monthly = "Enter the monthly rent in whole pounds.";
  }
  const properties=normaliseProperties(input,strict);
  clean.total_properties_owned=properties.total;clean.additional_properties=properties.items;Object.assign(errors,properties.errors);
  if(input.inactive_land_answers&&typeof input.inactive_land_answers==="object")clean.inactive_land_answers=validateLand({...input.inactive_land_answers,asset_type:"Land"},false,false).clean;
  clean=cleanBranches(clean);
  clean.resolved_route=resolveRoute(clean);
  applyFrontRunnerSave(clean);
  return { clean, errors };
}
export { O, FIELDS, validate, normalisePurpose };
