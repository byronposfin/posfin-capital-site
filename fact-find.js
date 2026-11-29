import {createLandJourney} from '/lib/ff-land-ui.js';
import {isLand} from '/lib/ff-land.js';
import { createPropertyEditor } from "/lib/ff-properties-ui.js?v=20261129-portfolio";
import { renderProperties } from "/lib/ff-properties.js?v=20261129-frseq";
import { BRANCH_FIELDS, FARM_FOLLOW_UPS, branchVisible, cleanBranches, routeCard } from "/lib/ff-routing.js?v=20261129-summary";
import { bindMoneyInput, bindPostcode } from "/lib/ff-inputs.js?v=20261128-property2";
import { FINDER_MARKUP, addressIsConfirmed, bindSecurityAddressPicker, openPopout } from "/lib/ff-address-picker.js?v=20261129-polish";
import { EXIT_NOTE_HTML, LIZZIE_CALL_HTML, LIZZIE_IDLE_MS, LIZZIE_INTRO_HTML, bindStory, exitNoteShouldOpen, exitStoryHtml, mountLizzieVideo, purposeStoryHtml } from "/lib/ff-story.js?v=20261129-oneline";
import { bindSpeech, speechButtonHtml } from "/lib/ff-speech.js?v=20261129-takehint";
import { money, redemptionBreakdown, renderScorecard } from "/lib/ff-finance.js?v=20261129-frnet";
import { looksLikeTestLead } from "/lib/ff-test-lead.js?v=20261129-frseq";
import { createSingleFlight, resumeTokenForLoad, stepHistoryOps } from "/lib/ff-save-queue.js?v=20261129-backstep";
import * as S from "/lib/ff-schema.js?v=20261129-oneline";
import { DEFAULT_CONTINGENCY, DEFAULT_LEGAL_ALLOWANCE, ELIGIBILITY_LINE, FRONT_RUNNER_KEYS, MAIN_LOAN_COMPLETION_LABEL, STAFF_KEYS, UNAVAILABLE_LINE, pocketCap, pocketFloor, pocketDefault, chosenPocket, pocketHeadline, boostBreakdown, boostQuestionLine, borrowerFrontRunnerCash, contingencyQuestionLine, costNoteLine, defaultSlider, frontRunnerDiagramHtml, frontRunnerDue, frontRunnerOfferLine, frontRunnerPopupLines, frontRunnerSectionHtml, frontRunnerTeaserVisible, illustrateFromAnswers, introModalHtml, loanScenarios, mainLoanPaysLine, pounds, receiveBreakdownLine, routeComparisonHtml, boostYesOption, boostNoOption, renderLoanScenarios, renderRequirementsLetter, roundedPounds, shouldOpenFrontRunnerIntro, speedModalHtml, staffFieldsVisible } from "/lib/ff-front-runner.js?v=20261129-minrepay";
import { scorecardTitle } from "/lib/ff-product-label.js?v=20261129-product";
import { loanAmountSteps, nearestLoanStep, loanAmountProblem, lenderGroups, matchLender, exitHelper, isRegulatedEnquiry, EXIT_OTHER, EXIT_OTHER_SALE, CHARGE_STATUS, mapChargeStatus, SQFT_PER_SQM, parseAreaEntry, areaToSqft } from "/lib/ff-choices.js?v=20261129-exitsale";
import { pageLabel, scrollMotion, stepScrollTop, topChromeOffset } from "/lib/ff-page.js?v=20261129-page";
/* Attribution (first touch, this browser tab only): utm_* and ?b=bh|chris. Sent with the fact find; no cookies. */
(function(){/* also capture when /fact-find is the landing page */try{var K="posfin_attr_v1",q=new URLSearchParams(location.search),a=JSON.parse(sessionStorage.getItem(K)||"null");
if(!a){a={landing_path:location.pathname,referrer:document.referrer&&new URL(document.referrer).host!==location.host?document.referrer:""};}
["utm_source","utm_medium","utm_campaign","utm_term","utm_content","b"].forEach(function(k){var v=q.get(k);if(v&&!a[k])a[k]=v.slice(0,150);});
sessionStorage.setItem(K,JSON.stringify(a));}catch(e){}})();

const O = S.O, F = S.FIELDS;
const CAL = "https://calendly.com/byron-hill/posfin-bridging-finance-consultation-30-min-byron";
let testMode = false;
let showTestBanner = false;
const STEPS = [
 {t:"About you", name:"You", s:"Your contact details and who owns the property.", f:[
  ["full_name","Full name *",{ac:"off",ph:""}],["phone","Phone *",{ph:"07700 900000",ac:"tel"}],
  ["email","Email *",{ph:"name@example.com",full:1}],
  ["applicant_dob","Date of birth *",{full:1,why:"Day, month and year. Applicants need to be 18 or over."}],
  ["asset_type","Security type *",{}],["ownership","Who owns the property? *",{}],
  ["company_name","Company name (if a company owns it)",{full:1}],
  ["property_experience","Property experience *",{full:1,why:"Lenders use how many properties you have owned or developed."}],
  ["test_mode_ack","I understand this is a PREVIEW form and I am using made-up details only *",{full:1,test:1}]]},
 {t:"The property", name:"Property", s:"The security, its value and how it is used.", f:[
  ["residential_type","Residential type",{}],
  ["security_postcode","Security postcode *",{full:1,ph:"SW1A 1AA"}],["security_address","Security address (property being borrowed against)",{full:1,ph:"Building number and street"}],
  ["home_same_as_security","Is your home address the same as the security address above?",{full:1}],
  ["home_address","Your home / residential address",{full:1,ph:"Building number and street"}],
  ["home_postcode","Home postcode",{full:1,ph:"SW1A 1AA"}],
  ["property_value","Estimated property value *",{ph:"£500,000"}],
  ["bedrooms","Number of bedrooms *",{why:"Lenders need this to price your loan quickly."}],
  ["bathrooms","Number of bathrooms",{}],["reception_rooms","Number of reception rooms",{}],
  ["garden","Garden",{}],["parking","Parking",{}],["parking_spaces","How many cars?",{}],
  ["square_footage","Floor area (optional)",{full:1}],
  ["property_first_charge_status","First charge status *",{}],["first_charge_expiry_month","When did it expire?",{full:1}],
  ["property_tenure","Tenure",{}],["lease_years_remaining","Years remaining on the lease",{}],
  ["rental_status","Is the property let? *",{why:"Lenders need the monthly rent when the property is let. Choose Not let if nobody pays rent."}],
  ["ast_available","Do you have an AST (Assured Shorthold Tenancy) agreement in place or available?",{full:1,why:"It may be requested later, so please have it ready if you have one."}],
  ["rental_income_monthly","Monthly rental income *",{ph:"£1,200",why:"The rent received each month, in whole pounds."}]]},
 {t:"The loan", name:"Loan", s:"Amount, purpose and how soon you need the funds.", f:[
  ["loan_amount","Amount you want to receive *",{ph:"£250,000",full:1,why:"This is the amount you want in your pocket. Mandatory redemptions are added on top. Minimum £100,000, in £5,000 steps."}],["loan_basis","What does this amount mean?",{full:1}],["purpose","Purpose *",{}],["timescale","When do you need the funds? *",{}],["charge_position","Charge position *",{full:1}],
  ["exit_plan","How will the loan be repaid? (your exit) *",{full:1}],
  ["exit_plan_other","Please describe how the loan will be repaid *",{full:1}]]},
 {t:"Existing borrowing", name:"Existing borrowing", s:"Any mortgages or charges already in place.", f:[
  ["first_charge_lender","First-charge lender *",{full:1}],
  ["first_charge_balance","First-charge balance (excluding any arrears)",{ph:"£150,000",why:"Enter arrears separately below."}],
  ["first_charge_status","Mortgage payment status *",{}],
  ["first_charge_arrears_amount","Mortgage arrears amount *",{why:"Total arrears owed, not included in the balance above."}],
  ["second_charges","Any second charges? *",{}],
  ["second_charge_provider","Second-charge lender *",{full:1}],
  ["second_charge_balance","Second-charge balance *",{ph:"£40,000"}],
  ["restrictions","Any title restrictions? *",{}],
  ["restriction_details","Please describe the restriction",{full:1}],
  ["redemption_structure","Mandatory redemptions",{full:1}]]},
 {t:"Credit & consent", name:"Credit & consent", s:"Your credit profile and the best time to contact you.", f:[
  ["legal_buffer","Your legal allowance choice *",{}],
  ["contingency_buffer","Your contingency choice *",{}],
  ["panel_solicitor_opt_in","Solicitor preference *",{full:1}],
  ["credit_profile","Credit profile *",{}],["credit_events","Any credit or insolvency issues? *",{}],
  ["credit_events_details","Please tell us briefly what happened and when *",{full:1}],
  ["missed_payments","Missed mortgage payments in the last 12 months",{}],
  ["contact_pref","Best time to contact you",{}],["notes","Anything else (optional)",{full:1}],
  ["ai_call_consent","I'm happy for Lizzie, Posfin's AI assistant, to handle the initial call with me before arranging the call with Byron or Chris, our senior brokers.",{full:1}],
  ["contact_consent","I agree to be contacted by Posfin Capital about my fact find *",{full:1}]]}
];
STEPS[1].f.push(...BRANCH_FIELDS.filter(f=>!f.retired).map(f=>[f.key,f.label,{full:1}]));
const OPT = {...O,ownership:O.ownership,asset_type:O.asset_type,residential_type:O.residential_type,purpose:O.purpose,timescale:O.timescale,charge_position:O.charge_position,
  first_charge_status:O.first_charge_status,arrears:O.yns,second_charges:O.yns,restrictions:O.restrictions,credit_profile:O.credit_profile,credit_events:O.credit_events,missed_payments:O.missed_payments,contact_pref:O.contact_pref,
  property_experience:O.property_experience,bedrooms:O.bedrooms,rental_status:O.rental_status};
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let step = 0, code = "", mode = "server", landArchive = null, namedTest = false;
const assisted = staffFieldsVisible(location.search);
let staffMemory = {};
const fmt = v => { const n=money(v); return n===null ? "Not sure" : Number.isFinite(n) ? "£"+n.toLocaleString("en-GB") : String(v??""); };
function teamFaces(){
  const people=[
    ["/assets/team/lizzie.webp","Lizzie, Posfin's AI assistant","Lizzie, AI assistant"],
    ["/assets/team/byron.webp","Byron, senior broker at Posfin Capital","Byron, senior broker"],
    ["/assets/team/chris.webp","Chris, senior broker at Posfin Capital","Chris, senior broker"]
  ];
  return `<div class="team-row">${people.map(([src,alt,cap])=>`<figure><img src="${src}" alt="${esc(alt)}" width="64" height="64" loading="lazy" decoding="async"><figcaption>${esc(cap)}</figcaption></figure>`).join("")}</div>`;
}
document.querySelector(".intro")?.insertAdjacentHTML("afterend", teamFaces());
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
function dobControl(k){
  const days=Array.from({length:31},(_,i)=>{const v=String(i+1).padStart(2,"0");return `<option value="${v}">${i+1}</option>`;}).join("");
  const months=MONTHS.map((name,i)=>{const v=String(i+1).padStart(2,"0");return `<option value="${v}">${name}</option>`;}).join("");
  const now=new Date().getFullYear(); let years="";
  for(let y=now;y>=1920;y--) years+=`<option value="${y}">${y}</option>`;
  const part=(name,label,opts)=>`<label class="dob-part">${label}<select id="${k}_${name}" data-dob="${k}" autocomplete="bday-${name==="day"?"day":name==="month"?"month":"year"}" aria-label="${label}"><option value="">${label}</option>${opts}</select></label>`;
  return `<div class="dob" data-dob-group="${k}">${part("day","Day",days)}${part("month","Month",months)}${part("year","Year",years)}</div><input type="hidden" id="${k}" name="${k}">`;
}
function expiryControl(){
  const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
  const monthOpts=months.map((name,i)=>{const v=String(i+1).padStart(2,"0");return `<option value="${v}">${name}</option>`;}).join("");
  const now=new Date().getFullYear();
  let years="";
  for(let y=now;y>=now-20;y--) years+=`<option value="${y}">${y}</option>`;
  return `<div class="expiry-row"><label class="l" for="first_charge_expiry_month_month">Month<select id="first_charge_expiry_month_month" autocomplete="off"><option value="">Month</option>${monthOpts}</select></label><label class="l" for="first_charge_expiry_month_year">Year<select id="first_charge_expiry_month_year" autocomplete="off"><option value="">Year</option>${years}</select></label></div><input type="hidden" id="first_charge_expiry_month" name="first_charge_expiry_month">`;
}
function loanControl(){
  return `<div class="amount-combo"><input type="text" id="loan_amount" name="loan_amount" inputmode="numeric" autocomplete="off" placeholder="£250,000" aria-autocomplete="list" aria-controls="loan_amount_list" aria-expanded="false"><div class="amount-list" id="loan_amount_list" hidden></div></div>`;
}
function areaControl(){
  return `<div class="area-row"><input type="text" id="square_footage_entry" inputmode="numeric" autocomplete="off" placeholder="e.g. 1,200 sq ft" aria-describedby="floor_area_unit_entered"><div class="unit-toggle" role="group" aria-label="Floor area unit"><button type="button" data-unit="sqft" aria-pressed="true">sq ft</button><button type="button" data-unit="sqm" aria-pressed="false">m²</button></div></div><input type="hidden" id="square_footage" name="square_footage"><input type="hidden" id="floor_area_unit_entered" name="floor_area_unit_entered" value="sqft">`;
}
const pair = (list) => list.map((value) => ({ value, label: value }));
const moneyChoice = (list) => list.map((value) => ({ value, label: value === "Not sure" ? "Not sure" : "£" + Number(value).toLocaleString("en-GB") }));
const CHOICES = {
  home_same_as_security: pair(["Yes", "No"]),
  second_charges: pair(["Yes", "No"]),
  restrictions: pair(["Yes", "No"]),
  first_charge_status: pair(CHARGE_STATUS),
  legal_buffer: moneyChoice(["0", "2000", "4000", "Not sure"]),
  contingency_buffer: moneyChoice(["0", "5000", "10000"]),
  panel_solicitor_opt_in: pair(["Use the Posfin panel solicitor", "Use my own solicitor", "Not sure — discuss on call"]),
  missed_payments: pair(["None", "One", "Two or more", "No mortgage during this period", "Not sure"]),
  contact_pref: pair(O.contact_pref),
  bedrooms: pair(["1", "2", "3", "4", "5+"]),
  bathrooms: pair(["1", "2", "3", "4+"]),
  reception_rooms: pair(["0", "1", "2", "3+"]),
  garden: pair(["Front", "Rear", "Front and rear", "Large", "None"]),
  property_tenure: pair(["Freehold", "Leasehold"]),
  timescale: [
    { value: "As soon as possible", label: "As soon as possible" },
    { value: "Within 2 weeks", label: "Within two weeks" },
    { value: "Within a month", label: "Within a month" },
    { value: "Flexible — no immediate pressure", label: "Flexible / no immediate pressure" },
  ],
  property_first_charge_status: [
    { value: "Mortgage expiring within 3 months", label: "Expiring within 3 months" },
    { value: "Mortgage expiring within 6 months", label: "Expiring within 6 months" },
    { value: "Mortgage expired", label: "Mortgage expired" },
    { value: "Current mortgage in term", label: "Current mortgage in term" },
  ],
};
function choiceControl(id, options, compact){
  const buttons = options.map((opt) => `<label class="choice-btn"><input type="radio" name="${id}__pick" value="${esc(opt.value)}"><span>${esc(opt.label)}</span></label>`).join("");
  return `<input type="hidden" id="${id}" name="${id}"><div class="choice-row${compact ? " compact" : ""}" role="radiogroup" aria-labelledby="lbl_${id}">${buttons}</div>`;
}
function paintChoice(id){
  const hidden = document.getElementById(id);
  if (!hidden) return;
  document.querySelectorAll(`input[name="${id}__pick"]`).forEach((radio) => {
    radio.checked = radio.value === hidden.value;
    radio.disabled = hidden.disabled;
  });
}
function paintChoices(){
  for (const id of ["home_same_as_security","second_charges","restrictions","first_charge_status","bedrooms","bathrooms","reception_rooms","garden","parking","parking_spaces","property_first_charge_status","property_tenure","timescale","legal_buffer","contingency_buffer","panel_solicitor_opt_in","missed_payments","contact_pref"]) paintChoice(id);
}
function bindChoices(){
  document.querySelectorAll(".choice-row input[type=radio]").forEach((radio) => {
    radio.addEventListener("change", () => {
      const id = radio.name.replace(/__pick$/, "");
      const hidden = document.getElementById(id);
      if (!hidden || hidden.disabled) return;
      hidden.value = radio.value;
      hidden.dispatchEvent(new Event("change", { bubbles: true }));
      if (id === "legal_buffer") syncLegalHelp();
      if (id === "panel_solicitor_opt_in") {
        const line = document.getElementById("frSolicitorChosen");
        if (line) line.textContent = hidden.value ? `Solicitor: ${hidden.value}` : "";
      }
    });
  });
}
function lenderControl(inputId, otherId){
  return `<div class="lender-combo"><input type="text" id="${inputId}" name="${inputId}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="${inputId}_list" placeholder="Type or choose a lender"><div class="lender-list" id="${inputId}_list" hidden></div></div><div class="lender-other hide" id="${otherId}_wrap"><label class="l" for="${otherId}">Other lender</label><input type="text" id="${otherId}" name="${otherId}" maxlength="100" autocomplete="off"></div>`;
}

// render
$("#steps").innerHTML = STEPS.map((st,i)=>`<section class="step" data-i="${i}">${i?`<button type="button" class="step-back" data-step-back>← Back</button>`:""}${i===0?LIZZIE_INTRO_HTML:""}<h2>${st.t}</h2><p class="sub">${st.s}</p><div class="grid">`+
 st.f.map(([k,l,o])=>{ const f=F[k]; const cls=((o.full||f.t==="textarea"||f.t==="bool")?"full":"")+(o.test?" test-only hide":""); let inp;
  const why=o.why?`<p class="why">${esc(o.why)}</p>`:"";
  const labelFor=f.t==="date"?`${k}_day`:k;
  if(k==="redemption_structure") return `<div class="full"><p class="why" id="redemption_note">Mandatory redemptions (second charges and arrears) are added on top of the amount you want to receive.</p><input type="hidden" id="redemption_structure" name="redemption_structure" value="Add on top of requested amount"></div>`;
  if(k==="bathrooms"||k==="reception_rooms"||k==="parking_spaces") return "";
  if(k==="bedrooms") return `<div class="full room-row"><div><p class="l" id="lbl_bedrooms">${esc(l)}</p>${choiceControl("bedrooms", CHOICES.bedrooms, true)}${why}<div class="err" id="e_bedrooms"></div></div><div><p class="l" id="lbl_bathrooms">Number of bathrooms</p>${choiceControl("bathrooms", CHOICES.bathrooms, true)}<div class="err" id="e_bathrooms"></div></div><div><p class="l" id="lbl_reception_rooms">Number of reception rooms</p>${choiceControl("reception_rooms", CHOICES.reception_rooms, true)}<div class="err" id="e_reception_rooms"></div></div></div>`;
  if(k==="parking") return `<div class="full"><p class="l" id="lbl_parking">Parking</p><div class="choice-stack"><p class="choice-kicker">Type</p>${choiceControl("parking", pair(["On street","Driveway","Garage"]), true)}<p class="choice-kicker" id="lbl_parking_spaces">Cars</p>${choiceControl("parking_spaces", pair(["1","2","3+"]), true)}</div><div class="err" id="e_parking"></div><div class="err" id="e_parking_spaces"></div></div>`;
  if(k==="legal_buffer") return `<div class="full"><p class="l" id="lbl_legal_buffer">${esc(l)}</p>${choiceControl("legal_buffer", CHOICES.legal_buffer, true)}<p class="why">£100 to £250 on account to open the file is typical, with the balance paid from the loan proceeds upon successful completion. Solicitor fees typically start from around £1,500. Our main panel firm for most deals is Ackroyds.</p><p class="why hide" id="legal_buffer_zero">Choosing £0 means no allowance for legal costs is included in your figures. You can change this later.</p><p class="why hide" id="legal_buffer_unsure">No problem. You can check with your solicitor, or we can talk it through on our call.</p><div class="err" id="e_legal_buffer"></div></div>`;
  if(CHOICES[k]){ const wide=["garden","property_first_charge_status","first_charge_status","timescale","home_same_as_security","contingency_buffer","panel_solicitor_opt_in","missed_payments","contact_pref"].includes(k); const compact=!["garden","property_first_charge_status","first_charge_status"].includes(k); return `<div class="${(wide?"full ":"")+cls}"><p class="l" id="lbl_${k}">${esc(l)}</p>${choiceControl(k, CHOICES[k], compact)}${why}<div class="err" id="e_${k}"></div></div>`; }
  if(k==="purpose") inp=purposeStoryHtml();
  else if(k==="exit_plan") inp=exitStoryHtml();
  else if(k==="loan_amount") inp=loanControl();
  else if(k==="first_charge_expiry_month") inp=expiryControl();
  else if(k==="home_address") inp=`<input type="text" id="${k}" name="posfin_home_line" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="160" placeholder="Building number and street">`;
  else if(k==="home_postcode") inp=`<input type="text" id="${k}" name="posfin_home_postcode" autocomplete="new-password" autocapitalize="characters" maxlength="10" placeholder="SW1A 1AA">`;
  else if(k==="square_footage") inp=areaControl();
  else if(k==="first_charge_lender") inp=lenderControl("first_charge_lender","first_charge_lender_other");
  else if(k==="second_charge_provider") inp=lenderControl("second_charge_provider","second_charge_lender_other");
  else if(f.t==="select"){ const opts=OPT[k]||[]; const preset=k==="property_style"?"Detached":k==="includes_farmland"?"No":""; inp=`<select id="${k}" name="${k}"><option value="">Please select</option>${opts.map(x=>`<option value="${esc(x)}"${x===preset?" selected":""}>${esc(["legal_buffer","contingency_buffer"].includes(k)&&x!=="Not sure"?"£"+Number(x).toLocaleString("en-GB"):x)}</option>`).join("")}</select>`; }
  else if(f.t==="textarea") inp=`${speechButtonHtml(k, f.max === 1000 ? { hint: true } : undefined)}<textarea id="${k}" name="${k}" maxlength="${f.max}" placeholder="${esc(o.ph||"")}"></textarea>`;
  else if(f.t==="date") inp=dobControl(k);
  else if(f.t==="bool"){ const notice=k==="contact_consent"?' <a href="/privacy-policy">Privacy notice</a>':""; const faces=k==="ai_call_consent"?teamFaces():""; return `<div class="${cls}">${faces}<label class="chk"><input type="checkbox" id="${k}" name="${k}"><span>${esc(l)}${notice}</span></label>${why}<div class="err" id="e_${k}"></div></div>`; }
  else { const ty=f.t==="email"?"email":f.t==="tel"?"tel":"text"; const im=(f.t==="money"||k==="lease_years_remaining")?' inputmode="numeric"':''; const upper=["first_charge_lender","second_charge_provider"].includes(k); const quiet=k==="security_address"; const ac=quiet?' autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false"':(o.ac?` autocomplete="${esc(o.ac)}"`:' autocomplete="off"'); const fieldName=quiet?"posfin_sec_line":k; inp=`<input type="${ty}" id="${k}" name="${fieldName}"${im}${upper?' style="text-transform:uppercase" oninput="this.value=this.value.toUpperCase()"':''} maxlength="${f.max||14}" placeholder="${esc(o.ph||"")}"${ac}>`; }
  const legalNote=k==="legal_buffer"?'<p class="why">£100 to £250 on account to open the file is typical, with the balance paid from the loan proceeds upon successful completion. Solicitor fees typically start from around £1,500. Our main panel firm for most deals is Ackroyds.</p><p class="why hide" id="legal_buffer_zero">Choosing £0 means no allowance for legal costs is included in your figures. You can change this later.</p><p class="why hide" id="legal_buffer_unsure">No problem. You can check with your solicitor, or we can talk it through on our call.</p>':(k==="exit_plan"?'<p class="why hide" id="exit_helper"></p>':"");
  return `<div class="${cls}"><label class="l" for="${labelFor}">${esc(l)}</label>${inp}${why}${legalNote}<div class="err" id="e_${k}"></div></div>`; }).join("")+`</div></section>`).join("");
bindChoices();
function syncLegalHelp(){
  const el=document.getElementById("legal_buffer");
  const zero=document.getElementById("legal_buffer_zero");
  const unsure=document.getElementById("legal_buffer_unsure");
  if(zero) zero.classList.toggle("hide", !el || el.value!=="0");
  if(unsure) unsure.classList.toggle("hide", !el || el.value!=="Not sure");
}
document.querySelector('.step[data-i="4"]')?.insertAdjacentHTML("beforeend", '<p class="why hide" id="exitSaleLater">We will ask for the address of the other property you plan to sell a little later. You do not need to enter it on this form.</p>');
syncLegalHelp();
document.getElementById("legal_buffer").addEventListener("change", syncLegalHelp);
for (const key of ["epc_rating","epc_certificate_number","epc_registration_date","epc_floor_area_m2","epc_habitable_rooms","epc_lookup_status"]) {
  const hidden=document.createElement("input"); hidden.type="hidden"; hidden.id=key; hidden.name=key; $("#ff").append(hidden);
}
const epcNote=document.createElement("p"); epcNote.id="epcNote"; epcNote.className="why full hide";
$("#security_address").parentElement.after(epcNote);
const propertiesHost=document.createElement('div');propertiesHost.id='propertiesEditor';document.querySelector('.step[data-i="1"]').append(propertiesHost);
const propertyEditor=createPropertyEditor(propertiesHost);
mountFrontRunner();
// Live formatting retains caret position, numeric keyboard and unresolved answers.
for (const [key, field] of Object.entries(F)) {
  const input=document.getElementById(key);
  if (input && field.t === "money") bindMoneyInput(input);
}
const postcode=$("#security_postcode"); bindPostcode(postcode); bindPostcode($("#home_postcode"));
postcode.insertAdjacentHTML("beforebegin", '<p id="addressConfirmed" class="address-confirmed" hidden><span id="addressConfirmedText"></span> <button type="button" id="addressChange" class="address-change">Change</button></p>');
postcode.insertAdjacentHTML("afterend", FINDER_MARKUP);
bindSecurityAddressPicker({postcodeInput:postcode,addressInput:$("#security_address"),button:$("#findAddress"),choices:$("#addressChoices"),message:$("#addressMessage")});
let addressEditing=false;
function addressParts(){
  return {postcode:postcode?.value||"", address:$("#security_address")?.value||"", editing:addressEditing};
}
function paintAddressConfirm(){
  const confirmed=addressIsConfirmed(addressParts());
  const box=$("#addressConfirmed");
  const text=$("#addressConfirmedText");
  if(text) text.textContent=`${(postcode?.value||"").trim()} — ${($("#security_address")?.value||"").trim()}`;
  if(box) box.hidden=!confirmed;
  for(const id of ["findAddress","security_address","addressMessage","addressChoices"]){
    const el=document.getElementById(id);
    if(el) el.hidden=confirmed;
  }
  if(postcode) postcode.hidden=confirmed;
  postcode?.labels?.[0]?.toggleAttribute("hidden", confirmed);
  document.querySelector('label[for="security_address"]')?.toggleAttribute("hidden", confirmed);
  document.querySelector(".address-choices-label")?.toggleAttribute("hidden", confirmed);
}
function seedAddress(){
  const q=new URLSearchParams(location.search);
  const seededPost=q.get(["security","postcode"].join("_"))||q.get("property_postcode")||"";
  const seededLine=q.get("security_address")||q.get("property_address")||"";
  let saved=null;
  try{ saved=JSON.parse(sessionStorage.getItem("posfin_ff_security")||"null"); }catch(e){}
  if(postcode && !postcode.value && (seededPost||saved?.postcode)) postcode.value=seededPost||saved.postcode;
  const line=$("#security_address");
  if(line && !line.value && (seededLine||saved?.address)) line.value=seededLine||saved.address;
  paintAddressConfirm();
}
$("#addressChange")?.addEventListener("click", ()=>{ addressEditing=true; paintAddressConfirm(); postcode?.focus(); });
$("#security_address")?.addEventListener("change", ()=>{
  addressEditing=false;
  try{ sessionStorage.setItem("posfin_ff_security", JSON.stringify({postcode:postcode?.value||"", address:$("#security_address")?.value||""})); }catch(e){}
  paintAddressConfirm();
});
seedAddress();
bindStory(document);
document.body.insertAdjacentHTML("beforeend", EXIT_NOTE_HTML);
bindSpeech(document);
function openExitNote(){
  const root=document.getElementById("exitNote");
  if(!root || root.dataset.open==="1" || document.querySelector(".fr-modal[data-open='1']")) return;
  const skip=document.getElementById("exitNoteSkip");
  const carryOn=document.getElementById("exitNoteContinue");
  const note=document.getElementById("exit_detail");
  if(!skip || !carryOn) return;
  const previous=document.activeElement;
  root.hidden=false;
  root.dataset.open="1";
  for(const el of document.body.children){ if(!el.classList.contains("fr-modal")) el.setAttribute("inert",""); }
  (note||skip).focus();
  function close(){
    root.hidden=true;
    delete root.dataset.open;
    document.removeEventListener("keydown", onKey, true);
    skip.removeEventListener("click", close);
    carryOn.removeEventListener("click", close);
    for(const el of document.body.children){ if(!el.classList.contains("fr-modal")) el.removeAttribute("inert"); }
    if(previous && typeof previous.focus==="function") previous.focus();
  }
  function onKey(e){ if(e.key==="Escape"){ e.preventDefault(); close(); } }
  document.addEventListener("keydown", onKey, true);
  skip.addEventListener("click", close);
  carryOn.addEventListener("click", close);
}
let lastExitNoted="";
function maybeOpenExitNote(headlineFocused){
  const value=document.getElementById("exit_plan")?.value||"";
  if(!exitNoteShouldOpen({ plan: value, alreadyNoted: lastExitNoted, headlineFocused })) return;
  lastExitNoted=value;
  openExitNote();
}
document.getElementById("exit_plan")?.addEventListener("change", ()=> maybeOpenExitNote(document.activeElement?.id==="exit_headline"));
document.getElementById("exit_headline")?.addEventListener("keydown", (event)=>{
  if(event.key!=="Enter") return;
  event.preventDefault();
  event.currentTarget.blur();
});
document.getElementById("exit_headline")?.addEventListener("focusout", (event)=>{
  if(event.relatedTarget?.closest?.(".story-chip")) return;
  maybeOpenExitNote(false);
});
mountLizzieVideo(document);
document.body.insertAdjacentHTML("beforeend", LIZZIE_CALL_HTML);
document.getElementById("lizzieCallYes")?.addEventListener("click", ()=>{ acceptLizzieCall(); });
document.getElementById("lizzieCallNo")?.addEventListener("click", ()=>{ const root=document.getElementById("lizzieCall"); if(root) root.hidden=true; });
function syncExpiry(){
  const hidden=document.getElementById("first_charge_expiry_month");
  const month=document.getElementById("first_charge_expiry_month_month");
  const year=document.getElementById("first_charge_expiry_month_year");
  if(!hidden||!month||!year) return;
  hidden.value=month.value&&year.value?`${year.value}-${month.value}`:"";
}
function fillExpiry(iso){
  const match=/^(\d{4})-(\d{2})$/.exec(String(iso||""));
  const month=document.getElementById("first_charge_expiry_month_month");
  const year=document.getElementById("first_charge_expiry_month_year");
  if(month) month.value=match?match[2]:"";
  if(year) year.value=match?match[1]:"";
  syncExpiry();
}
document.getElementById("first_charge_expiry_month_month")?.addEventListener("change", syncExpiry);
document.getElementById("first_charge_expiry_month_year")?.addEventListener("change", syncExpiry);
const landHost=document.createElement('section');landHost.className='card';landHost.id='landJourney';landHost.hidden=true;$('#ff').before(landHost);
const landJourney=createLandJourney({host:landHost,request:api,getCode:()=>code,setCode:c=>{code=c;},testMode:()=>testMode,onReturn:a=>{landArchive={...a,asset_type:'Land'};landJourney.stop();$('#ff').classList.remove('hide');a.asset_type=isLand(a)?'Residential':a.asset_type;fill(a);show(1);}});
function startLand(a){a={...(landArchive||{}),...a};$('#ff').classList.add('hide');document.querySelector('.intro').textContent='Your Land Fact Find. Save and finish later on any device.';landJourney.start(a);}
$('#asset_type').addEventListener('change',()=>{if(isLand({asset_type:$('#asset_type').value}))startLand(collect());});
$('#asset_type').value="Residential";
function syncBranches(){
  const a={};for(const key of Object.keys(F)){const el=document.getElementById(key);if(el)a[key]=el.value;}
  const res=$("#residential_type");res.disabled=a.asset_type!=="Residential";res.parentElement.classList.toggle('hide',res.disabled);
  const companyName=$("#company_name"), companyOwned=a.ownership==="Company";
  companyName.disabled=!companyOwned;
  companyName.parentElement.classList.toggle('hide',!companyOwned);
  if(!companyOwned) companyName.value="";
  const rent=$("#rental_income_monthly"), letOut=a.rental_status==="Let";
  if(rent){ rent.disabled=!letOut; rent.parentElement.classList.toggle("hide",!letOut); if(!letOut) rent.value=""; }
  const ast=$("#ast_available");
  if(ast){ ast.disabled=!letOut; ast.parentElement.classList.toggle("hide",!letOut); if(!letOut) ast.value=""; }
  const homeNeeded=S.homeAddressRequired(a);
  const homeSame=$("#home_same_as_security");
  const homeLine=$("#home_address");
  if(homeSame){ homeSame.disabled=!homeNeeded; homeSame.parentElement.classList.toggle("hide",!homeNeeded); if(!homeNeeded) homeSame.value=""; }
  const homeCode=$("#home_postcode");
  const sameHome=homeNeeded && homeSame?.value==="Yes";
  const askHome=homeNeeded && homeSame?.value==="No";
  if(homeLine){
    homeLine.readOnly=sameHome;
    homeLine.parentElement.classList.toggle("hide",!askHome);
    if(sameHome) homeLine.value=$("#security_address")?.value||"";
    if(!homeNeeded) homeLine.value="";
  }
  if(homeCode){
    homeCode.readOnly=sameHome;
    homeCode.parentElement.classList.toggle("hide",!askHome);
    if(sameHome) homeCode.value=$("#security_postcode")?.value||"";
    if(!homeNeeded) homeCode.value="";
  }
  const expired=a.property_first_charge_status==="Mortgage expired";
  const expiry=$("#first_charge_expiry_month");
  if(expiry){
    expiry.disabled=!expired;
    expiry.parentElement.classList.toggle("hide",!expired);
    for(const part of ["month","year"]){
      const el=document.getElementById(`first_charge_expiry_month_${part}`);
      if(el) el.disabled=!expired;
    }
    if(!expired){ expiry.value=""; fillExpiry(""); }
  }
  const years=$("#lease_years_remaining"), leasehold=a.property_tenure==="Leasehold";
  if(years){ years.disabled=!leasehold; years.parentElement.classList.toggle("hide",!leasehold); if(!leasehold) years.value=""; }
  const creditDetails=$("#credit_events_details"), creditYes=a.credit_events==="Yes — I can give some details";
  if(creditDetails){ creditDetails.disabled=!creditYes; creditDetails.parentElement.classList.toggle("hide",!creditYes); if(!creditYes) creditDetails.value=""; }
  const cars=$("#parking_spaces");
  if(cars) cars.disabled=false;
  const exitOther=$("#exit_plan_other"), exitOn=a.exit_plan===EXIT_OTHER;
  if(exitOther){ exitOther.disabled=!exitOn; exitOther.parentElement.classList.toggle("hide",!exitOn); if(!exitOn) exitOther.value=""; }
  const exitHelp=$("#exit_helper");
  if(exitHelp){ const text=exitHelper(a.exit_plan, isRegulatedEnquiry(a)); exitHelp.textContent=text; exitHelp.classList.toggle("hide", !text); }
  const exitLater=$("#exitSaleLater");
  if(exitLater) exitLater.classList.toggle("hide", a.exit_plan!==EXIT_OTHER_SALE);
  const noMortgage=a.first_charge_status==="No mortgage";
  for(const id of ["first_charge_lender","first_charge_balance"]){ const el=document.getElementById(id); if(!el) continue; el.disabled=noMortgage; el.parentElement.classList.toggle("hide", noMortgage); if(noMortgage) el.value=""; }
  const otherLender=$("#first_charge_lender_other");
  if(otherLender){ const show=!noMortgage && $("#first_charge_lender")?.value==="Other"; otherLender.disabled=!show; document.getElementById("first_charge_lender_other_wrap")?.classList.toggle("hide", !show); if(!show) otherLender.value=""; }
  const inArrears=a.first_charge_status==="In arrears"||a.first_charge_status==="Enforcement, receivers or repossession action";
  const arrearsEl=$("#first_charge_arrears_amount");
  if(arrearsEl){ arrearsEl.disabled=!inArrears; arrearsEl.parentElement.classList.toggle("hide", !inArrears); if(!inArrears) arrearsEl.value=""; }
  const secondYes=a.second_charges==="Yes";
  for(const id of ["second_charge_provider","second_charge_balance"]){ const el=document.getElementById(id); if(!el) continue; el.disabled=!secondYes; el.parentElement.classList.toggle("hide", !secondYes); if(!secondYes) el.value=""; }
  const otherSecond=$("#second_charge_lender_other");
  if(otherSecond){ const show=secondYes && $("#second_charge_provider")?.value==="Other"; otherSecond.disabled=!show; document.getElementById("second_charge_lender_other_wrap")?.classList.toggle("hide", !show); if(!show) otherSecond.value=""; }
  const restrictYes=a.restrictions==="Yes";
  const restrict=$("#restriction_details");
  if(restrict){ restrict.disabled=!restrictYes; restrict.parentElement.classList.toggle("hide", !restrictYes); if(!restrictYes) restrict.value=""; }
  for(const f of BRANCH_FIELDS){const el=document.getElementById(f.key),visible=branchVisible(f,a); if(!el) continue; el.disabled=!visible; el.parentElement.classList.toggle('hide',!visible); if(!visible && FARM_FOLLOW_UPS.includes(f.key)) el.value="";}
  paintChoices();
}
function applyFieldDefaults(){
  const style=document.getElementById("property_style");
  if(style && !style.value) style.value="Detached";
  const farm=document.getElementById("includes_farmland");
  if(farm && !farm.value) farm.value="No";
}
$("#ff").addEventListener('change',e=>{if(['asset_type','ownership','purpose','purpose_purchase','purpose_refurb','rental_status','property_tenure','property_first_charge_status','home_same_as_security','parking','exit_plan','first_charge_status','second_charges','restrictions','includes_farmland','farm_business','planning_status','consent_implemented','planning_intent','income_present','occupancy_present','cil_s106','credit_events','timescale','purchase_security_role','purchase_topup','purchase_lend_order'].includes(e.target.id)){syncBranches();updateFinancialReview();} syncFrontRunner(e);});
const rentalDefault=$("#rental_status"); if(rentalDefault && !rentalDefault.value) rentalDefault.value="Not let";
setupWidgets();
applyFieldDefaults();
syncBranches();
let epcSeen="";
function setHidden(id, value){ const el=document.getElementById(id); if(el) el.value=value==null?"":String(value); }
function showEpc(result){
  const note=$("#epcNote");
  setHidden("epc_lookup_status", result.status||"");
  if(result.status==="matched" && result.epc){
    const epc=result.epc;
    setHidden("epc_rating", epc.rating||"");
    setHidden("epc_certificate_number", epc.certificateNumber||"");
    setHidden("epc_registration_date", epc.registrationDate||"");
    setHidden("epc_floor_area_m2", epc.floorAreaM2??"");
    setHidden("epc_habitable_rooms", epc.habitableRooms??"");
    const bits=[epc.rating?"EPC "+epc.rating:"EPC found"];
    if(epc.registrationDate) bits.push("lodged "+epc.registrationDate);
    if(epc.floorAreaM2) bits.push(epc.floorAreaM2+" m²");
    if(epc.habitableRooms) bits.push(epc.habitableRooms+" habitable rooms");
    note.textContent=bits.join(" · ")+".";
    note.classList.remove("hide");
    const bedrooms=$("#bedrooms");
    if(bedrooms && !bedrooms.value && Number.isInteger(epc.bedrooms) && epc.bedrooms>=1 && epc.bedrooms<=20){
      bedrooms.value=epc.bedrooms>=5?"5+":String(epc.bedrooms);
      paintChoice("bedrooms");
    }
    return;
  }
  setHidden("epc_rating","");
  setHidden("epc_certificate_number",""); setHidden("epc_registration_date",""); setHidden("epc_floor_area_m2",""); setHidden("epc_habitable_rooms","");
  note.textContent=result.status==="no_match"?"We could not match an EPC for this address.":"EPC lookup is not available just now.";
  note.classList.remove("hide");
}
async function lookupEpc(){
  const postcode=$("#security_postcode")?.value||"", address=$("#security_address")?.value||"";
  const key=(postcode+"|"+address).replace(/\s/g,"").toUpperCase();
  if(address.trim().length<5 || key===epcSeen) return;
  epcSeen=key;
  try{
    const response=await fetch("/api/epc-lookup?postcode="+encodeURIComponent(postcode)+"&address="+encodeURIComponent(address));
    const result=await response.json();
    if((($("#security_postcode")?.value||"")+"|"+($("#security_address")?.value||"")).replace(/\s/g,"").toUpperCase()!==epcSeen) return;
    showEpc(result||{});
  }catch{ showEpc({status:"unavailable"}); }
}
$("#security_address").addEventListener("change", lookupEpc);
const productReview=document.createElement('div');productReview.id='productReview';$("#steps").after(productReview);
// Never strip signs/ranges/TBC while typing: shared validation preserves meaning.
const financialReview=document.createElement("div");financialReview.id="financialReview";$("#steps").after(financialReview);
const FACT_FIND_TITLE="Fact find · Posfin Capital";
function setScorecardChrome(on){
  const title=on?scorecardTitle(collect()):"";
  document.title=on?`${title} · Posfin Capital`:FACT_FIND_TITLE;
  const meta=document.querySelector('meta[name="description"]');
  if(meta) meta.content=on?"Your Posfin scorecard. The figures you asked for, kept in one record.":"Posfin fact find. A fact-finding form only. Nothing is sent to a lender.";
  const heading=document.querySelector("main h1");
  if(heading && heading.firstChild && heading.firstChild.nodeType===Node.TEXT_NODE) heading.firstChild.nodeValue=on?`${title} `:"Your fact find ";
}
function letterDate(){
  return new Date().toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});
}
function scorecardHtml(gross){
  const answers=collect();
  const scenarios=renderLoanScenarios(answers, gross);
  if(step>=4) return renderRequirementsLetter(answers,{scenarios, date:letterDate()});
  return renderScorecard(answers,{scenarios});
}
let scenarioGross=null, scenarioFor="", scenarioSerial=0, scenarioTimer=0;
function updateFinancialReview(){
  const answers=collect();
  productReview.innerHTML=routeCard(answers);
  productReview.classList.toggle("hide",step<2);
  financialReview.innerHTML=scorecardHtml(scenarioGross);
  financialReview.classList.toggle("hide",step<3);
  if(step>=4) setScorecardChrome(true);
  if(step>=3) scheduleScenarioQuote(answers);
}
function scheduleScenarioQuote(answers){
  const preview=loanScenarios(answers, null);
  const key=[preview.withFrontRunner.frontRunner, preview.withFrontRunner.contingency, preview.mainOnly.amount].join("|");
  if(!Number.isFinite(preview.withFrontRunner.frontRunner)){
    if(scenarioGross!=null){
      scenarioGross=null;
      scenarioFor="";
      financialReview.innerHTML=scorecardHtml(null);
    }
    return;
  }
  if(key===scenarioFor && Number.isFinite(scenarioGross)) return;
  clearTimeout(scenarioTimer);
  scenarioTimer=setTimeout(()=>{ refreshScenarioQuote(key); }, 180);
}
async function refreshScenarioQuote(key){
  const serial=++scenarioSerial;
  const {j}=await api({action:"quote", answers:collect()});
  if(serial!==scenarioSerial || !j || !j.ok || !Number.isFinite(j.frontRunnerGrossPounds)) return;
  scenarioGross=j.frontRunnerGrossPounds;
  scenarioFor=key;
  if(financialReview) financialReview.innerHTML=scorecardHtml(scenarioGross);
}
$("#ff").addEventListener("input",updateFinancialReview);$("#ff").addEventListener("change",updateFinancialReview);

function setupWidgets(){
  if(!document.getElementById("arrears_included_in_balance")){
    const kept=document.createElement("input");
    kept.type="hidden"; kept.id="arrears_included_in_balance"; kept.name="arrears_included_in_balance";
    $("#ff").append(kept);
  }
  const steps=loanAmountSteps();
  const loan=document.getElementById("loan_amount");
  const list=document.getElementById("loan_amount_list");
  if(loan && list){
    const ROW=44;
    const paint=()=>{
      const digits=loan.value.replace(/\D/g,"");
      const n=digits?Number(digits):NaN;
      const target=Number.isFinite(n)?nearestLoanStep(n, steps):steps[0];
      const index=Math.max(0, steps.indexOf(target));
      const start=Math.max(0, index-8);
      const end=Math.min(steps.length, start+24);
      list.innerHTML=`<div style="height:${start*ROW}px"></div>`+steps.slice(start,end).map(v=>`<button type="button" role="option" data-n="${v}" ${v===target?'aria-selected="true"':""}>£${v.toLocaleString("en-GB")}</button>`).join("")+`<div style="height:${(steps.length-end)*ROW}px"></div>`;
      list.querySelector("[aria-selected]")?.scrollIntoView({block:"nearest"});
    };
    loan.addEventListener("focus", ()=>{ list.hidden=false; loan.setAttribute("aria-expanded","true"); paint(); });
    loan.addEventListener("input", paint);
    loan.addEventListener("blur", ()=>{ setTimeout(()=>{ list.hidden=true; loan.setAttribute("aria-expanded","false"); }, 180); });
    list.addEventListener("mousedown", ev=>{
      const btn=ev.target.closest("button"); if(!btn) return;
      ev.preventDefault();
      loan.value="£"+Number(btn.dataset.n).toLocaleString("en-GB");
      loan.dispatchEvent(new Event("input",{bubbles:true}));
      list.hidden=true;
    });
  }
  bindLender(document.getElementById("first_charge_lender"), lenderGroups(false), "first_charge_lender_other");
  bindLender(document.getElementById("second_charge_provider"), lenderGroups(true), "second_charge_lender_other");
  document.querySelectorAll(".unit-toggle button").forEach(btn=>btn.addEventListener("click", ()=>setAreaUnit(btn.dataset.unit)));
}
function bindLender(input, groups, otherId){
  if(!input) return;
  const list=document.getElementById(input.id+"_list");
  if(!list) return;
  const other=document.getElementById(otherId);
  const rows=[];
  for(const [label, items] of groups) rows.push([label, items]);
  const known=rows.flatMap(([, items])=>items);
  if(!known.includes("Other")) rows.push(["", ["Other"]]);
  let choosing=false;
  const close=()=>{ list.hidden=true; list.innerHTML=""; input.setAttribute("aria-expanded","false"); };
  const paint=()=>{
    const q=input.value.trim().toLowerCase();
    const parts=[];
    for(const [label, items] of rows){
      const hits=items.filter(name=>!q || name.toLowerCase().includes(q));
      if(!hits.length) continue;
      if(label) parts.push(`<p>${esc(label)}</p>`);
      for(const name of hits) parts.push(`<button type="button" role="option">${esc(name)}</button>`);
    }
    list.innerHTML=parts.join("")||`<p>No matching lender</p>`;
  };
  const open=()=>{ paint(); list.hidden=false; input.setAttribute("aria-expanded","true"); };
  input.addEventListener("focus", open);
  input.addEventListener("input", ()=>{
    if(choosing) return;
    if(other && input.value!=="Other") other.value="";
    open();
    syncBranches();
  });
  input.addEventListener("keydown", (event)=>{ if(event.key==="Escape"){ event.preventDefault(); close(); } });
  list.addEventListener("mousedown", (event)=>{
    if(event.target.closest&&event.target.closest("button")) event.preventDefault();
  });
  list.addEventListener("click", (event)=>{
    const btn=event.target.closest&&event.target.closest("button");
    if(!btn) return;
    choosing=true;
    input.value=btn.textContent;
    if(btn.textContent!=="Other" && other) other.value="";
    close();
    input.dispatchEvent(new Event("input",{bubbles:true}));
    input.dispatchEvent(new Event("change",{bubbles:true}));
    choosing=false;
    syncBranches();
  });
  document.addEventListener("pointerdown", (event)=>{
    if(list.hidden) return;
    if(event.target===input || list.contains(event.target)) return;
    close();
  });
  document.addEventListener("keydown", (event)=>{ if(event.key==="Escape" && !list.hidden) close(); });
}
function setAreaUnit(next){
  const entry=document.getElementById("square_footage_entry"), unitEl=document.getElementById("floor_area_unit_entered");
  if(!entry||!unitEl) return;
  const prev=unitEl.value==="sqm"?"sqm":"sqft";
  if(prev===next) return;
  const n=parseAreaEntry(entry.value);
  unitEl.value=next;
  if(Number.isFinite(n) && n>0){
    const sqft=prev==="sqm"?n*SQFT_PER_SQM:n;
    const shown=next==="sqm"?sqft/SQFT_PER_SQM:sqft;
    entry.value=Math.round(shown).toLocaleString("en-GB");
  }
  entry.placeholder=next==="sqm"?"e.g. 110 m²":"e.g. 1,200 sq ft";
  document.querySelectorAll(".unit-toggle button").forEach(btn=>btn.setAttribute("aria-pressed", btn.dataset.unit===next?"true":"false"));
}
function dobPart(k, part){ return document.getElementById(`${k}_${part}`); }
function syncDob(k){
  const hidden=document.getElementById(k); if(!hidden) return;
  const day=String(dobPart(k,"day")?.value||"").replace(/\D/g,"");
  const month=String(dobPart(k,"month")?.value||"").replace(/\D/g,"");
  const year=String(dobPart(k,"year")?.value||"").replace(/\D/g,"");
  hidden.value=day&&month&&year.length===4?`${year}-${month.padStart(2,"0")}-${day.padStart(2,"0")}`:"";
}
function fillDobParts(k, iso){
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||""));
  const day=dobPart(k,"day"), month=dobPart(k,"month"), year=dobPart(k,"year");
  if(!day||!month||!year) return;
  day.value=match?match[3]:"";
  month.value=match?match[2]:"";
  year.value=match?match[1]:"";
}
function syncFloorArea(){
  const entry=document.getElementById("square_footage_entry"), hidden=document.getElementById("square_footage"), unitEl=document.getElementById("floor_area_unit_entered");
  if(!entry||!hidden||!unitEl) return;
  const unit=unitEl.value==="sqm"?"sqm":"sqft";
  const sqft=areaToSqft(entry.value, unit);
  hidden.value=Number.isFinite(sqft)?String(sqft):"";
}
function collect(){ syncFloorArea(); syncExpiry(); const a={}; for(const k of Object.keys(F)){ const el=document.getElementById(k); if(!el || el.disabled) continue; if(k==="test_mode_ack"&&!testMode) continue; if(F[k].t==="date") syncDob(k); if(F[k].t==="bool") a[k]=el.checked; else if(el.value) a[k]=el.value; } const arrearsStatus=a.first_charge_status==="In arrears"||a.first_charge_status==="Enforcement, receivers or repossession action"; const kept=document.getElementById("arrears_included_in_balance"); if(arrearsStatus){ a.arrears="Yes"; a.arrears_included_in_balance=a.arrears_included_in_balance==="Balance includes arrears"?"Balance includes arrears":"Balance excludes arrears"; } else if(a.first_charge_status==="No mortgage"){ a.arrears="No"; a.first_charge_balance="0"; delete a.first_charge_lender; delete a.first_charge_arrears_amount; delete a.arrears_included_in_balance; if(kept) kept.value=""; } else if(a.first_charge_status){ a.arrears="No"; delete a.first_charge_arrears_amount; delete a.arrears_included_in_balance; if(kept) kept.value=""; } if(a.second_charge_provider) a.second_charge_lender=a.second_charge_provider; const answers=withStaff(cleanBranches({...a,...propertyEditor.collect(),...(landArchive?{inactive_land_answers:landArchive}:{})})); if(explicitTestJourney()) answers.test_journey=true; return answers; }
function explicitTestJourney(){ try { return new URLSearchParams(location.search).get("test")==="1"; } catch(e) { return false; } }
function restoreContingencyChoice(){ const saved=document.getElementById("contingency_yes")?.value||document.getElementById("front_runner_add_contingency")?.value; document.querySelectorAll('input[name="fr_add_contingency"]').forEach(el=>{ el.checked=!!saved && el.value===saved; }); const boost=document.getElementById("boost_yes")?.value; document.querySelectorAll('input[name="fr_boost"]').forEach(el=>{ el.checked=!!boost && el.value===boost; }); }
function fill(a){ rememberStaff(a); a={...a,purpose:S.normalisePurpose(a?.purpose ?? a?.loanPurpose ?? a?.loan_purpose)}; if(a.exit_plan && !(S.O.exit_plan||[]).includes(a.exit_plan)){ a.exit_plan_other=a.exit_plan_other||a.exit_plan; a.exit_plan=EXIT_OTHER; } if(a.first_charge_status){ const mapped=mapChargeStatus(a.first_charge_status); a.first_charge_status=mapped; } landArchive=a?.inactive_land_answers||landArchive; for(const [k,v0] of Object.entries(a||{})){ let v=v0; const el=document.getElementById(k); if(!el || !F[k]) continue; if(k==="legal_buffer") v=S.normaliseLegalBuffer(v); if(k==="contingency_buffer") v=S.normaliseContingencyBuffer(v); if(k==="first_charge_lender") v=matchLender(v, lenderGroups(false)); if(k==="second_charge_provider"||k==="second_charge_lender") v=matchLender(v, lenderGroups(true)); if(F[k].t==="bool") el.checked=v===true; else el.value=F[k].t==="money"?fmt(v):v; if(F[k].t==="date") fillDobParts(k, el.value); if(k==="first_charge_expiry_month") fillExpiry(el.value); } restoreFloorArea(a); propertyEditor.fill(a); restoreContingencyChoice(); applyFieldDefaults(); syncBranches();syncLegalHelp(); keepDeclarationUnticked(); paintAddressConfirm(); if(a?.security_address) epcSeen=(String(a.security_postcode||"")+"|"+String(a.security_address)).replace(/\s/g,"").toUpperCase(); }
function restoreFloorArea(a){
  const entry=document.getElementById("square_footage_entry"), unitEl=document.getElementById("floor_area_unit_entered");
  if(!entry||!unitEl) return;
  const unit=a.floor_area_unit_entered==="sqm"?"sqm":"sqft";
  unitEl.value=unit;
  const sqft=Number(a.square_footage);
  if(Number.isFinite(sqft) && sqft>0){ const shown=unit==="sqm"?Math.round(sqft/SQFT_PER_SQM):sqft; entry.value=shown.toLocaleString("en-GB"); }
  else entry.value="";
  entry.placeholder=unit==="sqm"?"e.g. 110 m²":"e.g. 1,200 sq ft";
  document.querySelectorAll(".unit-toggle button").forEach(btn=>btn.setAttribute("aria-pressed", btn.dataset.unit===unit?"true":"false"));
}
function withStaff(answers){
  if(!assisted){
    for(const key of STAFF_KEYS){
      if((answers[key]==null || answers[key]==="") && staffMemory[key]!=null && staffMemory[key]!=="") answers[key]=staffMemory[key];
    }
  }
  return answers;
}
function rememberStaff(answers){
  if(!answers) return;
  for(const key of STAFF_KEYS) if(answers[key]!=null && answers[key]!=="") staffMemory[key]=answers[key];
}
function keepDeclarationUnticked(){
  const box=document.getElementById("declared");
  if(box) box.checked=false;
  const stamp=document.getElementById("declared_at");
  if(stamp) stamp.value="";
}
function restComplete(){
  const {errors}=S.validate(collect(), true, testMode);
  return Object.keys(errors).every(key=>FRONT_RUNNER_KEYS.includes(key));
}
function seenModal(key){
  try{ return sessionStorage.getItem(key)==="1"; }catch(e){ return false; }
}
function openModal(id, storageKey){
  if(seenModal(storageKey) || document.querySelector(".fr-modal[data-open='1']")) return false;
  const root=document.getElementById(id);
  const dialog=root?.querySelector("[role='dialog']");
  const button=dialog?.querySelector("button");
  if(!root || !dialog || !button) return;
  try{ sessionStorage.setItem(storageKey,"1"); }catch(e){}
  const previous=document.activeElement;
  root.hidden=false;
  root.dataset.open="1";
  for(const el of document.body.children){ if(!el.classList.contains("fr-modal")) el.setAttribute("inert",""); }
  button.focus();
  function close(){
    root.hidden=true;
    delete root.dataset.open;
    document.removeEventListener("keydown", onKey, true);
    for(const el of document.body.children){ if(!el.classList.contains("fr-modal")) el.removeAttribute("inert"); }
    if(previous && typeof previous.focus==="function") previous.focus();
  }
  function onKey(e){
    if(e.key==="Escape"){ e.preventDefault(); close(); return; }
    if(e.key!=="Tab") return;
    e.preventDefault();
    button.focus();
  }
  document.addEventListener("keydown", onKey, true);
  button.addEventListener("click", close, {once:true});
  return true;
}
function eligibilityShowing(){
  const el=document.getElementById("frontRunnerEligibility");
  return !!el && el.textContent===ELIGIBILITY_LINE && !el.closest(".hide");
}
function onDeclaredChange(){
  const box=document.getElementById("declared");
  const stamp=document.getElementById("declared_at");
  if(!box) return;
  if(box.checked){
    if(stamp) stamp.value=new Date().toISOString();
    if(eligibilityShowing()) openModal("frontRunnerSpeed","posfin_ff_fr_speed");
  }else if(stamp) stamp.value="";
}
function renderFrontRunnerFigures(lines){
  const figures=lines.map(line=>{
    const split=line.indexOf(": ");
    const label=split<0?line:line.slice(0,split);
    const value=split<0?"":line.slice(split+2);
    return `<div class="fr-split-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }).join("");
  return `<div class="fr-split-box">${figures}</div>`;
}
let livePocketRange=false;
let frWasDue=false;
let frOpenedSignature="";
function syncFrontRunner(event){
  const block=document.getElementById("frontRunner");
  if(!block) return;
  const answers=collect();
  const offer=frontRunnerDue(answers);
  const teasing=frontRunnerTeaserVisible(answers, STEPS[step]?.t);
  block.classList.toggle("hide", !offer.due && !teasing);
  const teaser=document.getElementById("frTeaser");
  const figures=document.getElementById("frFigures");
  if(teaser) teaser.hidden=!teasing;
  if(figures) figures.hidden=teasing || !offer.due;
  const banner=document.getElementById("frOfferBanner");
  if(banner){
    const pocketEl=document.getElementById("front_runner_amount");
    const chosen=pocketEl?.dataset.pocketSet==="1";
    const pocket=chosen?money(pocketEl.value):0;
    const pocketN=Number.isFinite(pocket)&&pocket>0?Math.round(pocket):0;
    const showBanner=offer.due && Number.isFinite(offer.redemptions);
    banner.hidden=!showBanner;
    banner.textContent=showBanner?frontRunnerOfferLine(offer.redemptions, pocketN):"";
  }
  const intro=shouldOpenFrontRunnerIntro({ due:offer.due, signature:offer.signature, openedSignature:frOpenedSignature, commit:!!(event&&event.type==="change") });
  if(!offer.due && frWasDue && frOpenedSignature){ try{ sessionStorage.removeItem("posfin_ff_fr_intro:"+frOpenedSignature); }catch(e){} }
  if(intro.clearSeen && offer.signature){ try{ sessionStorage.removeItem("posfin_ff_fr_intro:"+offer.signature); }catch(e){} }
  if(intro.open) openModal("frontRunnerIntro","posfin_ff_fr_intro:"+offer.signature);
  frOpenedSignature=intro.openedSignature;
  frWasDue=offer.due;
  const yes=document.getElementById("front_runner")?.value==="Yes";
  document.getElementById("frontRunnerYes")?.classList.toggle("hide", !yes);
  let view=illustrateFromAnswers(collect());
  const available=!!(yes && view.picture.available);
  document.getElementById("frontRunnerOffer")?.classList.toggle("hide", !available);
  const unavailable=document.getElementById("frontRunnerUnavailable");
  if(unavailable){
    unavailable.classList.toggle("hide", !yes || view.picture.available);
    unavailable.textContent=yes && !view.picture.available ? UNAVAILABLE_LINE : "";
  }
  const red=document.getElementById("front_runner_redemptions");
  if(red){
    const hideRed=!available || view.redemptionsKnown;
    red.disabled=hideRed;
    red.parentElement.classList.toggle("hide", hideRed);
  }
  const slider=document.getElementById("front_runner_amount");
  if(slider){
    slider.disabled=!yes;
    if(available){
      const maximum=view.picture.maximum;
      const cap=pocketCap(maximum, view.redemptions);
      slider.min="0";
      slider.max=String(cap);
      slider.step="5000";
      if(document.activeElement===slider || livePocketRange) slider.dataset.pocketSet="1";
      const current=money(slider.value);
      const picked=slider.dataset.pocketSet==="1" && Number.isFinite(current);
      const next=picked?Math.min(cap, Math.max(0, Math.round(current/5000)*5000)):0;
      slider.value=String(next);
      slider.setAttribute("aria-valuemin", "0");
      slider.setAttribute("aria-valuemax", slider.max);
      slider.setAttribute("aria-valuenow", slider.value);
      slider.setAttribute("aria-valuetext", pounds(Number(slider.value)));
    }
  }
  paintPocketHeadline(view);
  const solicitorLine=document.getElementById("frSolicitorChosen");
  if(solicitorLine){
    const choice=document.getElementById("panel_solicitor_opt_in")?.value||"";
    solicitorLine.textContent=choice?`Solicitor: ${choice}`:"";
  }
  view=illustrateFromAnswers(collect());
  const chosen=document.getElementById("frontRunnerChosen");
  if(chosen) chosen.textContent=available?pounds(view.picture.cashToBorrower):"";
  const maxEl=document.getElementById("frontRunnerMax");
  if(maxEl){
    const cap=Number(document.getElementById("front_runner_amount")?.max);
    maxEl.textContent=available && Number.isFinite(cap)?`Up to ${pounds(cap)}`:"";
  }
  const elig=document.getElementById("frontRunnerEligibility");
  if(elig) elig.textContent=available?ELIGIBILITY_LINE:"";
  const sameQuote=available && quotedFor===walkKey(view.picture);
  paintFrontRunnerWalk(view.picture, sameQuote?quotedGross:null, available);
  if(available) scheduleFrontRunnerQuote();
}
function paintPocketHeadline(view){
  const host=document.getElementById("frPocketHeadline");
  if(!host) return;
  const slider=document.getElementById("front_runner_amount");
  const pocket=money(slider?.value);
  const redemptions=Number.isFinite(view?.redemptions)?Math.round(view.redemptions):0;
  const line=pocketHeadline(Number.isFinite(pocket)?pocket:0, redemptions);
  const amount=document.getElementById("frPocketHeadlineAmount");
  const phrase=document.getElementById("frPocketHeadlinePhrase");
  const under=document.getElementById("frHeadlineRedemptions");
  host.hidden=line.mode==="none";
  if(amount) amount.textContent=line.mode==="none"?"":roundedPounds(line.amount);
  if(phrase) phrase.textContent=line.phrase;
  if(under){
    under.hidden=!(line.redemptions>0);
    under.textContent=line.redemptions>0?`Redemptions cleared separately: ${roundedPounds(line.redemptions)}`:"";
  }
  const closeHost=document.getElementById("frPocketClose");
  const closeAmount=document.getElementById("frPocketCloseAmount");
  if(closeHost) closeHost.hidden=line.mode==="none";
  if(closeAmount) closeAmount.textContent=line.mode==="none"?"":roundedPounds(line.amount);
}
function walkKey(picture){
  return [picture?.redemptions, picture?.cashToBorrower, picture?.netLoan].join("|");
}
function paintRedemptionSplit(picture){
  const set=(id, text)=>{ const el=document.getElementById(id); if(el) el.textContent=text||""; };
  const breakdown=redemptionBreakdown(collect());
  const redemptions=picture && Number.isFinite(picture.redemptions) ? Math.round(picture.redemptions) : (Number.isFinite(breakdown.total) ? breakdown.total : 0);
  const pocket=picture && Number.isFinite(picture.cashToBorrower) ? Math.round(picture.cashToBorrower) : 0;
  const lines=frontRunnerPopupLines({ pocket, redemptions, items: breakdown.items });
  const now=document.getElementById("frNow");
  if(now){
    now.replaceChildren();
    if(picture){
      const amount=document.createElement("strong");
      amount.textContent=(lines.net.match(/£[\d,]+/)||[""])[0];
      now.append("FrontRunner ", amount, " net paid now.");
    }
  }
  const fig=document.getElementById("frPocketFig");
  if(fig) fig.textContent=picture ? lines.amount : "";
  set("frPocketLine", picture ? lines.pocket : "");
  const wrap=document.getElementById("frRedemptions");
  if(wrap) wrap.hidden=!picture || !lines.showRedemptions;
  set("frClears", picture && lines.showRedemptions ? lines.clearing : "");
}
function paintRouteCompare(picture, addOn){
  const host=document.getElementById("frRouteCompare");
  if(!host) return;
  if(!picture || !Number.isFinite(picture.netLoan)){ host.innerHTML=""; return; }
  const legal=Number.isFinite(picture.legal)?picture.legal:DEFAULT_LEGAL_ALLOWANCE;
  const contingencyAmount=Number.isFinite(picture.contingency)&&picture.contingency>0?picture.contingency:DEFAULT_CONTINGENCY;
  const contingency=addOn?contingencyAmount:0;
  const pocket=Number.isFinite(picture.cashToBorrower)?Math.round(picture.cashToBorrower):0;
  const redemptions=Number.isFinite(picture.redemptions)?Math.round(picture.redemptions):0;
  const sums=borrowerFrontRunnerCash({ pocket, redemptions, mainNet:picture.netLoan, legal, contingency });
  host.innerHTML=routeComparisonHtml({
    original:Math.round(picture.netLoan),
    raised:sums?sums.raised:null,
    paidNow:pocket,
    cost:sums?sums.cost:null,
    legal:sums?sums.legal:legal,
    contingency:sums?sums.contingency:contingency,
  });
}
function paintFrontRunnerWalk(picture, gross, available){
  const set=(id, text)=>{ const el=document.getElementById(id); if(el) el.textContent=text||""; };
  paintRedemptionSplit(available ? picture : null);
  const source=document.getElementById("front_runner_amount");
  const box=document.getElementById("frPocketAmount");
  const range=document.getElementById("frPocketSlider");
  if(source && range){
    range.min="0";
    range.step="5000";
    const cap=Math.max(0, Math.floor(Number(source.max||0)/5000)*5000);
    range.max=String(cap);
    if(!livePocketRange && document.activeElement!==range && document.activeElement!==box){
      const snapped=Math.round(Number(source.value||0)/5000)*5000;
      range.value=String(Math.min(cap, Math.max(0, snapped)));
    }
  }
  if(box && range && document.activeElement!==box) box.value=`£${Number(range.value||0).toLocaleString("en-GB")}`;
  const boostYes=document.querySelector('input[name="fr_boost"]:checked')?.value==="Yes";
  const contingencyChoice=document.querySelector('input[name="fr_add_contingency"]:checked')?.value||"";
  const addOn=boostYes && contingencyChoice==="Yes";
  paintRouteCompare(picture, addOn);
  const boostPanel=document.getElementById("frBoostYes");
  if(boostPanel) boostPanel.hidden=!boostYes;
  const boostField=document.getElementById("boost_yes");
  if(boostField) boostField.value=document.querySelector('input[name="fr_boost"]:checked')?.value||"";
  const contingencyField=document.getElementById("contingency_yes");
  if(contingencyField) contingencyField.value=contingencyChoice;
  const chosen=document.getElementById("front_runner_add_contingency");
  if(chosen) chosen.value=contingencyChoice;
  const raisedField=document.getElementById("raised_main_loan");
  const simple=available && picture ? borrowerFrontRunnerCash({
    pocket:picture.cashToBorrower,
    redemptions:picture.redemptions,
    mainNet:picture.netLoan,
    legal:Number.isFinite(picture.legal)?picture.legal:DEFAULT_LEGAL_ALLOWANCE,
    contingency:0,
  }) : null;
  if(!simple){
    set("frNetFig", available && picture ? roundedPounds(picture.frontRunnerTotal) : "");
    set("frGrossFig", "to confirm");
    set("frRepaid", available ? "Repays as to confirm." : "");
    set("frBalance", "");
    set("frBalanceLine", "");
    set("frCompletionOpen", "");
    set("frCompletionRepay", "");
    set("frCompletionLeft", "");
    set("frMainPays", "");
    set("frTotalLine", "");
    set("frReceiveNote", "");
    set("frPremiumLine", "");
    set("frCostNote", "");
    set("frRaise", "");
    set("frBoostYesLabel", "Yes");
    set("frBoostNoLabel", "No");
    set("frOriginal", "");
    set("frRaised", "");
    set("frCostLine", "");
    set("frLegalLine", "");
    set("frRaisedEquation", "");
    set("frContingencyQ", "");
    if(raisedField) raisedField.value="";
    return;
  }
  const legal=Number.isFinite(picture.legal)?picture.legal:DEFAULT_LEGAL_ALLOWANCE;
  const contingencyAmount=Number.isFinite(picture.contingency)&&picture.contingency>0?picture.contingency:DEFAULT_CONTINGENCY;
  const sums=borrowerFrontRunnerCash({
    pocket:picture.cashToBorrower,
    redemptions:picture.redemptions,
    mainNet:picture.netLoan,
    legal,
    contingency:addOn?contingencyAmount:0,
  });
  if(!sums) return;
  const breakdown=boostBreakdown(sums);
  set("frRepaid", `Repays as ${roundedPounds(sums.frGross)}*.`);
  set("frMainPays", mainLoanPaysLine(sums.mainNet, sums.frGross));
  set("frCompletionOpen", `Your ${roundedPounds(sums.mainNet)} main loan completes.`);
  set("frCompletionRepay", `The Front Runner (${roundedPounds(sums.frGross)}*) is repaid from it straight away.`);
  set("frCompletionLeft", `That leaves you with ${roundedPounds(sums.left)}.`);
  set("frBalanceLine", "");
  set("frTotalLine", `Total you receive: ${roundedPounds(sums.totalReceived)}`);
  const receivedNow = Number.isFinite(sums.receivedNow) ? sums.receivedNow : sums.paidNow;
  set("frReceiveNote", receiveBreakdownLine({ net: receivedNow, left: sums.left, main: sums.mainNet, gross: sums.frGross, total: sums.totalReceived }));
  set("frPremiumLine", `Cost: ${roundedPounds(sums.cost)}`);
  set("frCostNote", costNoteLine(receivedNow, sums.frGross));
  set("frNetFig", roundedPounds(sums.paidNow));
  set("frGrossFig", roundedPounds(sums.frGross));
  set("frBalance", roundedPounds(sums.left));
  set("frRaise", boostQuestionLine(sums.mainNet, sums.cost));
  set("frBoostYesLabel", boostYesOption({ raised: sums.boostedMain, legal, original: sums.mainNet, contingency: addOn ? contingencyAmount : 0 }));
  set("frBoostNoLabel", boostNoOption({ original: sums.mainNet, total: sums.totalReceived, gross: sums.frGross }));
  set("frOriginal", boostYes ? `Original main loan ${roundedPounds(sums.mainNet)}` : "");
  set("frRaised", boostYes ? `Raised main loan ${roundedPounds(sums.boostedMain)}` : "");
  set("frCostLine", boostYes ? breakdown.cost : "");
  set("frLegalLine", boostYes ? breakdown.legal : "");
  set("frRaisedEquation", boostYes ? breakdown.equation : "");
  set("frContingencyQ", boostYes ? contingencyQuestionLine(contingencyAmount) : "");
  if(raisedField) raisedField.value=boostYes?String(sums.boostedMain):"";
}
let quotedGross=null, quotedFor="";
let quoteSerial=0, quoteTimer=0;
function scheduleFrontRunnerQuote(){
  clearTimeout(quoteTimer);
  quoteTimer=setTimeout(()=>{ refreshFrontRunnerQuote(); }, 180);
}
async function refreshFrontRunnerQuote(){
  const results=document.getElementById("frontRunnerResults");
  const yes=document.getElementById("front_runner")?.value==="Yes";
  if(!results || !yes){ if(results) results.innerHTML=""; return; }
  const serial=++quoteSerial;
  const view=illustrateFromAnswers(collect());
  const key=walkKey(view.picture);
  const {j}=await api({action:"quote", answers:collect()});
  if(serial!==quoteSerial || !j || !j.ok || !Number.isFinite(j.frontRunnerGrossPounds)) return;
  quotedGross=j.frontRunnerGrossPounds;
  quotedFor=key;
  paintFrontRunnerWalk(view.picture, quotedGross, true);
}
async function loadStaffProducts(){
  if(!assisted) return;
  const select=document.getElementById("front_runner_product");
  if(!select) return;
  try{
    const response=await fetch("/api/factfind?staff=front-runner",{cache:"no-store"});
    const body=await response.json();
    if(!body || !Array.isArray(body.products)) return;
    const current=select.value;
    select.innerHTML=`<option value="">Please select</option>${body.products.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join("")}`;
    if(current) select.value=current;
  }catch(e){}
}
function openDiagram(){
  const root=document.getElementById("frontRunnerDiagram");
  const button=root?.querySelector(".fr-cta");
  if(!root || !button) return;
  root.hidden=false;
  const close=()=>{ root.hidden=true; button.removeEventListener("click", close); };
  button.addEventListener("click", close);
}
function mountFrontRunner(){
  const actions=document.querySelector("#ff .actions");
  if(!actions) return;
  const holder=document.createElement("div");
  holder.innerHTML=frontRunnerSectionHtml({assisted});
  actions.before(holder.firstElementChild);
  document.body.insertAdjacentHTML("beforeend", introModalHtml()+speedModalHtml()+frontRunnerDiagramHtml());
  document.getElementById("openFrontRunnerDiagram")?.addEventListener("click", ()=>openDiagram());
  const repaintFrontRunner=()=>{
    const view=illustrateFromAnswers(collect());
    paintFrontRunnerWalk(view.picture, quotedGross, document.getElementById("front_runner")?.value==="Yes" && view.picture.available);
  };
  document.querySelectorAll('input[name="fr_add_contingency"],input[name="fr_boost"]').forEach(el=>el.addEventListener("change", ()=>{ repaintFrontRunner(); updateFinancialReview(); }));
  const commitPocket=(raw)=>{
    const slider=document.getElementById("front_runner_amount");
    if(!slider) return;
    const floor=Number(slider.min)||0;
    const maximum=Number(slider.max)||floor;
    let next=money(raw);
    next=Number.isFinite(next)?Math.round(next/5000)*5000:floor;
    next=Math.min(maximum, Math.max(floor, next));
    slider.dataset.pocketSet="1";
    slider.value=String(next);
    slider.dispatchEvent(new Event("input",{bubbles:true}));
    slider.dispatchEvent(new Event("change",{bubbles:true}));
  };
  document.getElementById("frAdjustPocket")?.addEventListener("click", ()=>{
    document.getElementById("frPocketPay")?.scrollIntoView({block:"center", behavior:"smooth"});
    document.getElementById("frPocketAmount")?.focus();
  });
  document.getElementById("frPocketSlider")?.addEventListener("input", (event)=>commitPocket(event.target.value));
  document.getElementById("frPocketAmount")?.addEventListener("change", (event)=>commitPocket(event.target.value));
  document.getElementById("frPocketDown")?.addEventListener("click", ()=>{
    const current=money(document.getElementById("frPocketAmount")?.value)||Number(document.getElementById("front_runner_amount")?.value)||0;
    commitPocket(current-5000);
  });
  document.getElementById("frPocketUp")?.addEventListener("click", ()=>{
    const current=money(document.getElementById("frPocketAmount")?.value)||Number(document.getElementById("front_runner_amount")?.value)||0;
    commitPocket(current+5000);
  });
  document.getElementById("declared")?.addEventListener("change", onDeclaredChange);
  loadStaffProducts();
}
function paintPageIndicator(){
  let el=document.getElementById("pageIndicator");
  if(!el){
    el=document.createElement("p");
    el.id="pageIndicator";
    el.className="page-indicator";
    el.setAttribute("aria-live","polite");
    el.setAttribute("aria-atomic","true");
  }
  const section=document.querySelector(`.step[data-i="${step}"]`);
  if(section && el.parentNode!==section) section.prepend(el);
  const label=pageLabel(step, STEPS);
  if(el.textContent!==label) el.textContent=label;
}
function scrollStepIntoView(){
  const el=document.getElementById("pageIndicator");
  if(!el || typeof el.getBoundingClientRect!=="function") return;
  const boxes=[];
  document.querySelectorAll("header, .testbar").forEach(node=>{
    if(node.classList.contains("hide") || node.hidden) return;
    const style=getComputedStyle(node);
    const rect=node.getBoundingClientRect();
    boxes.push({position:style.position, top:rect.top, bottom:rect.bottom});
  });
  let reduced=false;
  try{ reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches; }catch(e){ reduced=false; }
  const top=stepScrollTop({indicatorTop:el.getBoundingClientRect().top, scrollY:window.scrollY||window.pageYOffset||0, chrome:topChromeOffset(boxes), gap:12});
  window.scrollTo({top, left:0, behavior:scrollMotion(reduced)});
}
function show(i, opts){ const last=Math.max(0,STEPS.length-1); step=Math.max(0,Math.min(last,Number.isFinite(i)?i:0)); document.querySelectorAll(".step").forEach(s=>s.classList.toggle("hide",+s.dataset.i!==step)); paintPageIndicator();
  document.querySelectorAll("#rail div").forEach((d,j)=>{d.classList.toggle("on",j===step);d.classList.toggle("done",j<step)});
  $("#back").classList.toggle("hide", step===0); $("#next").textContent=step===4?"Submit fact find":"Continue"; setScorecardChrome(step>=4); syncBranches(); updateFinancialReview(); syncFrontRunner(); noteLizzieStep(step);
  if(opts&&opts.fromPop) return;
  const marked=history.state&&Number.isInteger(history.state.ffStep)?history.state.ffStep:null;
  for(const op of stepHistoryOps(marked, step)) history[op.method==="replace"?"replaceState":"pushState"]({ffStep:op.step}, "", location.href);
}
try{ if("scrollRestoration" in history) history.scrollRestoration="manual"; }catch(e){}
function goBack(){ clearErr(); if(step<=0) return; if(history.state&&history.state.ffStep===step) history.back(); else { show(step-1); scrollStepIntoView(); } }
window.addEventListener("popstate", (event)=>{
  const next=event.state&&Number.isInteger(event.state.ffStep)?event.state.ffStep:0;
  const before=step;
  show(next,{fromPop:true});
  if(step!==before) scrollStepIntoView();
});
const lizzieStepVisits={};
let lizzieIdleTimer=0;
function lizzieTyping(){
  const el=document.activeElement;
  if(!el) return false;
  if(el.tagName==="TEXTAREA") return true;
  if(el.tagName!=="INPUT") return false;
  return ["text","email","tel","search","number","password"].includes(String(el.type||"text").toLowerCase());
}
function lizzieOffered(){
  try{ return sessionStorage.getItem("posfin_lizzie_call")==="1"; }catch(e){ return false; }
}
function maybeLizzieCall(phone, opts){
  if(!(opts && opts.allowFocused) && lizzieTyping()) return;
  const number=phone||document.getElementById("phone")?.value||"";
  if(!number || lizzieOffered()) return;
  const root=document.getElementById("lizzieCall");
  if(!root || root.hidden===false) return;
  try{ sessionStorage.setItem("posfin_lizzie_call","1"); }catch(e){}
  root.hidden=false;
}
function noteLizzieStep(i){
  lizzieStepVisits[i]=(lizzieStepVisits[i]||0)+1;
  if(lizzieStepVisits[i]>=3) maybeLizzieCall();
}
function armLizzieIdle(){
  clearTimeout(lizzieIdleTimer);
  lizzieIdleTimer=setTimeout(()=>maybeLizzieCall(undefined, {allowFocused:true}), LIZZIE_IDLE_MS);
}
async function acceptLizzieCall(){
  const broker=/chris/i.test(new URLSearchParams(location.search).get("b")||"")?"Chris":"Byron";
  const stamp=document.getElementById("lizzie_call_requested_at");
  const who=document.getElementById("lizzie_call_broker");
  if(stamp && !stamp.value) stamp.value=new Date().toISOString();
  if(who) who.value=broker;
  const root=document.getElementById("lizzieCall");
  if(root) root.hidden=true;
  try{
    await api({action:"lizzie_call", broker, later:false, accepted:true, name:document.getElementById("full_name")?.value||"", phone:document.getElementById("phone")?.value||"", email:document.getElementById("email")?.value||""});
  }catch(e){}
}
function setStatus(t,c){ const s=$("#status"); s.textContent=t; s.className="status "+(c||""); }
function clearErr(){ document.querySelectorAll(".err").forEach(e=>e.textContent=""); document.querySelectorAll(".bad").forEach(e=>e.classList.remove("bad")); }
function showErr(errs){ clearErr(); const entries=Object.entries(errs||{}); const fieldLevel=entries.some(([k])=>/^prop_\d+_/.test(k)); let first=null, firstEl=null; for(const [k,m] of entries){ if(fieldLevel && k==="additional_properties") continue; const e=document.getElementById("e_"+k), el=document.getElementById(k); if(e) e.textContent=m; if(el){el.classList.add("bad"); const day=dobPart(k,"day"); if(day) day.classList.add("bad"); const group=el.type==="hidden"?el.parentElement?.querySelector(".choice-row"):null; if(group) group.classList.add("bad");} if(first===null && (el||e)){ first=k; firstEl=(el&&el.type==="hidden"?el.parentElement?.querySelector(".choice-row"):null)||el||e; } } if(firstEl && typeof firstEl.scrollIntoView==="function") firstEl.scrollIntoView({behavior:"smooth",block:"center"}); return first; }
function stepErrors(i){ const a=collect(), {errors}=S.validate(a,true,testMode); const keys=STEPS[i].f.map(x=>x[0]);if(i===1)keys.push("total_properties_owned","additional_properties"); const out={}; for(const k of keys) if(errors[k]) out[k]=errors[k]; if(i===1) for(const [k,v] of Object.entries(errors)) if(/^prop_\d+_/.test(k)) out[k]=v; return out; }
function stepForKey(k){ if(k==="total_properties_owned"||k==="additional_properties"||/^prop_\d+_/.test(k)) return 1; if(FRONT_RUNNER_KEYS.includes(k)) return 4; return STEPS.findIndex(s=>s.f.some(x=>x[0]===k)); }
function commitFocus(){ const el=document.activeElement; if(el && el!==document.body && typeof el.blur==="function") el.blur(); }
function setMode(m, why){ mode=m; const el=$("#mode");
  el.textContent = m==="server" ? (testMode?"Preview · saved to test database":"Saved securely") : "Saved on this device only";
  el.className="mode"+(m==="local"?" local":"");
  const fb=$("#fallback"); if(fb) fb.classList.toggle("hide", m!=="local");
  if(m==="local" && why) console.warn("factfind fallback:", why); }
function paintTestBanner(){
 const banner=$("#previewBanner");
 let named=namedTest;
 try { named=named||looksLikeTestLead(collect()); } catch(e) {}
 const on=!!(showTestBanner||explicitTestJourney()||named);
 if(banner){
  banner.textContent=on?"TEST ENVIRONMENT, not a live submission":"";
  banner.classList.toggle("hide",!on);
 }
 document.body.classList.toggle("has-test-banner",on);
}
function setTestMode(t){ testMode=!!t;
 const notice=$("#previewNotice");
 if(notice) notice.textContent=testMode?"PREVIEW: do not enter real personal details. Use made-up test data only. Test submissions are stored in the preview database and send a reference-only test alert to Byron. No personal details are included in that alert and nothing is sent to a lender.":"";
 document.querySelectorAll(".test-only").forEach(e=>{ if(e.id==="previewBanner") return; e.classList.toggle("hide",!testMode); });
 paintTestBanner(); }
let lastHealth=0;
async function checkHealth(){
  lastHealth=Date.now();
  try{ const r=await fetch("/api/factfind",{method:"GET",cache:"no-store"}); const h=await r.json();
    showTestBanner=h.showTestBanner===true; setTestMode(h.testMode===true || h.testRun===true || explicitTestJourney());
    if(looksLikeTestLead(collect())) namedTest=true;
    if(h.ready){ setMode("server"); return true; }
    setMode("local", h.reason||h.db||"not_ready"); return false;
  }catch(e){ setTestMode(testMode); setMode("local","health_unreachable"); return false; }
}
function showCode(c){ code=c; $("#codeOut").textContent=c; $("#linkOut").value=location.origin+"/fact-find?resume="+encodeURIComponent(c); $("#resume").classList.add("show"); try{sessionStorage.setItem("posfin_ff_resume", c);}catch(e){} try{var u=new URL(location.href);u.searchParams.delete("resume");history.replaceState({ffStep:step},"",u.pathname+u.search+u.hash);}catch(e){} }

function attribution(){ try{ return JSON.parse(sessionStorage.getItem("posfin_attr_v1")||"{}")||{}; }catch(e){ return {}; } }
async function api(body){ body={...body,attribution:attribution()}; let r; try{ r=await fetch("/api/factfind",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}); }catch(e){ return {status:0,j:{error:"network"}}; } let j={}; try{j=await r.json();}catch(e){} return {status:r.status,j}; }
const down = s => s===0 || s>=500;
// local fallback store
const LS="posfin_ff_local_v1"; const lget=()=>{try{return JSON.parse(localStorage.getItem(LS)||"{}")}catch(e){return {}}}; const lput=d=>localStorage.setItem(LS,JSON.stringify(d));
const lcode=()=>{const A="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",b=new Uint8Array(12);crypto.getRandomValues(b);const s=[...b].map(x=>A[x%32]).join("");return s.match(/.{4}/g).join("-")};
const norm=c=>String(c||"").toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(.{4})(?=.)/g,"$1-");

async function doSave(){
  commitFocus();
  $("#save").disabled=true;
  try{
    for(let attempt=0; attempt<2; attempt++){
      const answers=collect();
      if(looksLikeTestLead(answers)) namedTest=true;
      if(mode==="server"){
        const {status,j}=await api({action:"save",code,step:step+1,answers});
        if(down(status)){ setMode("local", j.error); continue; }
        if(!j.ok){ setStatus(j.error==="already_submitted"?"This fact find has already been submitted.":(j.message||"Could not save just now. Please try again."),"bad"); return false; }
        if(j.testMode) namedTest=true;
        showCode(j.code); setStatus((testMode?"Draft saved to the test database at ":"Draft saved securely at ")+new Date(j.savedAt).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})+".","ok"); return true;
      }
      if(Date.now()-lastHealth>30000 && await checkHealth()) continue;
      const d=lget(); if(!code) code=lcode(); d[code]={answers,step:step+1,status:"draft",savedAt:new Date().toISOString()}; lput(d); showCode(code);
      setStatus("Saved on this device only. Our secure online save is unavailable right now, so nothing has been sent to us yet.","warn"); return true;
    }
    setStatus("Could not save.","bad"); return false;
  }catch(e){ if(mode==="server"){ setMode("local"); return doSave(); } setStatus("Could not save.","bad"); return false; }
  finally{ if($("#save")) $("#save").disabled=false; }
}
const save = createSingleFlight(doSave);
async function resume(c){
  c=norm(c); const rs=$("#resumeStatus"); if(!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)){ rs.textContent="Please enter the 12-character code."; rs.className="status bad"; return; }
  rs.textContent="Opening…"; rs.className="status";
  try{
    if(mode==="server"){
      const {status,j}=await api({action:"load",code:c});
      if(down(status)) { setMode("local", j.error); return resume(c); }
      if(!j.ok){ rs.textContent=j.message||"Could not open that draft."; rs.className="status bad"; return; }
      if(j.status==="submitted"){ rs.textContent="That fact find has already been submitted (ref "+j.reference+")."; rs.className="status ok"; return; }
      fill(j.answers); showCode(c); if(isLand(j.answers))startLand(j.answers);else show((j.step||1)-1); rs.textContent="Draft "+j.reference+" opened."; rs.className="status ok"; $("#resbox").open=false; setStatus("Welcome back. Your saved answers are filled in.","ok");
    } else {
      const d=lget()[c]; if(!d){ rs.textContent="No draft with that code on this device."; rs.className="status bad"; return; }
      fill(d.answers); showCode(c); show((d.step||1)-1); rs.textContent="Draft opened from this device."; rs.className="status ok";
    }
  }catch(e){ if(mode==="server"){ setMode("local"); return resume(c);} rs.textContent="Could not open that draft."; rs.className="status bad"; }
}
function metaLeadContext(){
  try{ if(window.PosfinMeta&&typeof window.PosfinMeta.leadContext==="function") return window.PosfinMeta.leadContext(); }catch(e){}
  let event_id="";
  try{ event_id=crypto.randomUUID(); }catch(e){}
  let marketing=true;
  try{ if(window.PosfinMeta&&typeof window.PosfinMeta.marketingAllowed==="function") marketing=window.PosfinMeta.marketingAllowed()!==false; }catch(e){}
  return {event_id, event_source_url:location.origin+location.pathname, marketing};
}
function trackMetaLead(eventId){
  try{ if(eventId&&window.PosfinMeta&&typeof window.PosfinMeta.trackLead==="function") window.PosfinMeta.trackLead(eventId); }catch(e){}
}
async function submit(){
  const all=S.validate(collect(),true,testMode).errors; if(Object.keys(all).length){ const k=showErr(all); const si=stepForKey(k); if(si>=0) show(si); setStatus("Please check the highlighted answers.","bad"); return; }
  if(!code && !(await save(true))) return;
  $("#next").disabled=true; setStatus("Submitting…");
  try{
    if(mode==="server"){
      const metaLead=metaLeadContext();
      const {status,j}=await api({action:"submit",code,answers:collect(),meta_lead:metaLead});
      if(down(status)){ setMode("local", j.error); $("#next").disabled=false; return submit(); }
      if(!j.ok){ if(j.fieldErrors){ const k=showErr(j.fieldErrors); const si=stepForKey(k); if(si>=0) show(si); } setStatus(j.message||"Could not submit. Please check your answers.","bad"); return; }
      if(j.testMode||looksLikeTestLead(collect())) namedTest=true;
      if(!(testMode||namedTest)&&metaLead.marketing!==false) trackMetaLead(metaLead.event_id);
      const phone=document.getElementById("phone")?.value||"";
      const summary=scorecardHtml(scenarioGross);
      $("#ff").innerHTML='<h2>Your scorecard is saved</h2><p id="submittedReference"></p><p>Thank you. We will review your declared figures and confirm the outstanding details together.</p><p>Your Lending Options Report has been prepared. It is released on a short call with Byron, Chris or Lizzie.</p>'+summary+'<p><a class="btn btn-primary" href="'+CAL+'" target="_blank" rel="noopener">Book your call</a></p><p><a href="/">Back to the home page</a></p>';
      setScorecardChrome(true);
      maybeLizzieCall(phone, {allowFocused:true});
      $("#submittedReference").textContent="Reference: "+j.reference+((testMode||namedTest)?" — test, excluded from live lead counts and alerts":"");
      paintTestBanner();
      window.scrollTo({top:0,behavior:"smooth"});
    } else {
      // Never pretend a local-only submit reached us. Re-check the server once, else show the not-sent panel.
      if(await checkHealth()){ $("#next").disabled=false; code=""; if(await save(true)) return submit(); }
      const d=lget(); d[code]={answers:collect(),status:"not_sent",savedAt:new Date().toISOString()}; lput(d);
      setStatus("Not sent. Your answers are saved on this device only. Please call us or book a 15-minute call, or try again in a few minutes.","bad");
      const fb=$("#fallback"); fb.classList.remove("hide"); fb.classList.add("urgent"); fb.scrollIntoView({behavior:"smooth",block:"center"});
    }
  } finally { if($("#next")) $("#next").disabled=false; }
}
let nextBusy=false;
$("#next").addEventListener("click",async()=>{
  commitFocus();
  if(step===4) return submit();
  const e=stepErrors(step);
  if(Object.keys(e).length){ showErr(e); setStatus("Please check the highlighted answers.","bad"); return; }
  clearErr();
  if(nextBusy) return;
  nextBusy=true;
  const btn=$("#next");
  btn.disabled=true; btn.textContent="Saving…";
  const before=step;
  try{ const ok=await save(true); if(ok!==false) show(step+1); }
  finally{ nextBusy=false; if($("#next")){ $("#next").disabled=false; if($("#next").textContent==="Saving…") $("#next").textContent=step===4?"Submit fact find":"Continue"; } }
  if(step!==before) scrollStepIntoView();
});
$("#back").addEventListener("click", goBack);
$("#steps").addEventListener("click", (event)=>{ if(event.target.closest("[data-step-back]")) goBack(); });
$("#save").addEventListener("click",()=>save(false));
$("#resumeBtn").addEventListener("click",()=>resume($("#resumeCode").value));
$("#linkOut").addEventListener("focus",e=>e.target.select());

// init
paintTestBanner(); show(0); armLizzieIdle(); document.addEventListener("input", armLizzieIdle, true); document.addEventListener("keydown", armLizzieIdle, true); await checkHealth(); $("#ff").inert=false;
const q=new URLSearchParams(location.search);
let storedResume="", navigation="navigate";
try{ storedResume=sessionStorage.getItem("posfin_ff_resume")||""; }catch(e){}
try{ const nav=performance.getEntriesByType("navigation")[0]; if(nav&&nav.type) navigation=nav.type; }catch(e){}
const resumeDecision=resumeTokenForLoad({ query:q.get("resume")||"", handedOff:window.__posfinResumeCode||"", stored:storedResume, navigation });
const resumeToken=resumeDecision.token;
if(resumeDecision.clearStored){ try{ sessionStorage.removeItem("posfin_ff_resume"); }catch(e){} }
const p=S.normalisePurpose(q.get("purpose") ?? q.get("loanPurpose") ?? q.get("loan_purpose")); if(p && O.purpose.includes(p)) document.getElementById("purpose").value=p;
const pt=q.get("asset"); if(pt && O.asset_type.includes(pt)) document.getElementById("asset_type").value=pt;
applyFieldDefaults();
syncBranches();
if(!resumeToken&&(isLand({asset_type:pt})||q.get("lane")==="land"))startLand({...collect(),asset_type:pt||"Land"});
if(resumeToken){ $("#resbox").open=true; $("#resumeCode").value=resumeToken; resume(resumeToken); }
$("#retryBtn").addEventListener("click",async()=>{ setStatus("Checking…"); const ok=await checkHealth(); setStatus(ok?"Connected. You can save and submit as normal.":"Still unavailable. Please call us or book a 15-minute call.", ok?"ok":"bad"); });

/* Clear a field's error as soon as the user edits it */
document.addEventListener("input", clearOne, true);
document.addEventListener("change", clearOne, true);
function clearOne(ev){ const el=ev.target; if(!el||!el.id) return; if(el.dataset&&el.dataset.dob) syncDob(el.dataset.dob); const key=el.dataset&&el.dataset.dob?el.dataset.dob:el.id; const errs=stepErrors(step); if(!errs[key]){ const e=document.getElementById("e_"+key); if(e) e.textContent=""; el.classList.remove("bad"); const hidden=document.getElementById(key); if(hidden) hidden.classList.remove("bad"); } if(!Object.keys(errs).length){ const status=$("#status"); if(status&&status.textContent.startsWith("Please check the highlighted answers")) setStatus(""); } if(["full_name","company_name","notes"].includes(el.id)&&looksLikeTestLead(collect())) namedTest=true; livePocketRange=el.id==="frPocketSlider"; if(el.id==="front_runner_amount"||el.id==="frPocketSlider"){ const pocket=document.getElementById("front_runner_amount"); if(pocket) pocket.dataset.pocketSet="1"; } syncFrontRunner(ev); livePocketRange=false; }
