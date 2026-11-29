import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../lib/ff-schema.js";
import { routeCard, LIKELY_ROUTE_SECOND, LIKELY_ROUTE_SECOND_IN_TERM, LIKELY_ROUTE_FIRST } from "../lib/ff-routing.js";
import { addressIsConfirmed } from "../lib/ff-address-picker.js";
import { priceNhf } from "../lib/ff-frontrunner-pricing.js";
import { frontRunnerDiagramHtml, renderLoanScenarios, renderRequirementsLetter } from "../lib/ff-front-runner.js";
import { LIZZIE_CALL_HTML, LIZZIE_CALL_LINE, LIZZIE_CALL_MINUTES, LIZZIE_CALL_NO, LIZZIE_CALL_YES, LIZZIE_IDLE_MS, LIZZIE_LINE, PURPOSE_CHIPS, applyChip, exitNoteShouldOpen, planFromTypedHeadline, purposeStoryHtml, storyFromAnswers } from "../lib/ff-story.js";
import { buildLorModel, lorSnapshot } from "../lib/lor-report.js";

test("the route follows first charge, second charge, and a mortgage still in term", () => {
  const second = routeCard({ charge_position: "Second charge — current mortgage stays in place" });
  const inTerm = routeCard({
    charge_position: "Second charge — current mortgage stays in place",
    property_first_charge_status: "Current mortgage in term",
  });
  const first = routeCard({ charge_position: "First charge — replacing/clearing the current lender" });
  assert.match(second, new RegExp(LIKELY_ROUTE_SECOND.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(inTerm, new RegExp(LIKELY_ROUTE_SECOND_IN_TERM.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(inTerm, /data-term="in-term"/);
  assert.match(first, new RegExp(LIKELY_ROUTE_FIRST.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(second + inTerm + first, /first- or second-charge borrowing/);
  assert.doesNotMatch(inTerm, /interest rate|\b90\s+days\b|FCA authorised/i);
});

test("purpose and exit answers are kept separately for the borrower story", () => {
  const saved = validate({
    purpose: "Refinance / repay existing lender",
    purpose_headline: "Refinance",
    purpose_detail: "Clear the expensive loan and tidy the charges.",
    purpose_care: "I want the family to stay in the house.",
    purpose_pain: "The lender is pressing this month.",
    exit_plan: "Sale of the security property (preferred)",
    exit_headline: "Sell this property",
    exit_detail: "A buyer is already interested.",
  }, false, false);
  assert.equal(saved.clean.purpose_headline, "Refinance");
  assert.equal(saved.clean.purpose_care, "I want the family to stay in the house.");
  assert.equal(saved.clean.raw_answers.purpose_pain, "The lender is pressing this month.");
  assert.equal(saved.clean.raw_answers.exit_detail, "A buyer is already interested.");
  assert.deepEqual(storyFromAnswers(saved.clean).purpose_detail, saved.clean.purpose_detail);
  const page = purposeStoryHtml();
  assert.match(page, /What is this money for/);
  assert.match(page, /Why does this matter to you/);
  assert.match(page, /story-chip/);
  assert.equal(PURPOSE_CHIPS[1].value, "Refinance / repay existing lender");
  const snap = lorSnapshot({
    lead: { answers: saved.clean },
    subject: { address: "1 Test Street", postcode: "SW1A 1AA" },
    avm: {}, comps: [], portals: {},
  });
  const model = buildLorModel({ snapshot: snap, versionNo: 1, diff: [], reference: "TEST", createdAt: "2026-11-29" });
  assert.match(model.text, /Purpose: Refinance/);
  assert.match(model.text, /Why it matters: I want the family to stay in the house/);
  assert.match(model.text, /Exit, in their words: A buyer is already interested/);
  assert.equal(model.compliance.ok, true, model.compliance.failures.join(","));
});

test("a chosen address is confirmed once, and the Front Runner hero keeps typically", () => {
  assert.equal(addressIsConfirmed({ postcode: "SW1A 1AA", address: "1 Test Street", editing: false }), true);
  assert.equal(addressIsConfirmed({ postcode: "SW1A 1AA", address: "", editing: false }), false);
  assert.equal(addressIsConfirmed({ postcode: "SW1A 1AA", address: "1 Test Street", editing: true }), false);
  const diagram = frontRunnerDiagramHtml();
  assert.match(diagram, /fr-days-kicker">Typically/);
  assert.match(diagram, /fr-days-line"><span class="fr-days-num[^>]*>3–5<\/span> working days when everything is clean/);
  assert.match(diagram, /how quickly you respond/);
  assert.ok(diagram.indexOf("fr-hero") < diagram.indexOf("frPocket"));
  const form = readFileSync(new URL("../fact-find.js", import.meta.url), "utf8");
  const story = readFileSync(new URL("../lib/ff-story.js", import.meta.url), "utf8");
  assert.match(form, /id="addressChange"/);
  assert.match(form, /LIZZIE_INTRO_HTML/);
  assert.match(story, /I'm Lizzie, I'll guide you through this/);
  assert.match(story, /assets\/team\/lizzie\.webp/);
  assert.doesNotMatch(story, /byron\.webp/);
  assert.equal(LIZZIE_LINE, "I'm Lizzie, I'll guide you through this.");
  assert.equal(LIZZIE_CALL_LINE, "Prefer to talk it through?");
  assert.equal(LIZZIE_CALL_MINUTES, "Tap to call Lizzy, our assistant, on 07365 587773.");
  assert.match(LIZZIE_CALL_HTML, /lizzie-call-note/);
  assert.match(LIZZIE_CALL_HTML, /class="lizzie-call-number"/);
  assert.match(LIZZIE_CALL_HTML, />07365 587773</);
  assert.equal(LIZZIE_CALL_YES, "Call Lizzy now on 07365 587773");
  assert.equal(LIZZIE_CALL_NO, "Not now");
  assert.equal(LIZZIE_IDLE_MS, 50000);
  assert.match(LIZZIE_CALL_HTML, /id="lizzieCallYes"/);
  assert.match(LIZZIE_CALL_HTML, /href="tel:\+447365587773"/);
  assert.match(LIZZIE_CALL_HTML, /id="lizzieCallNo"/);
  assert.doesNotMatch(LIZZIE_CALL_HTML, /I'm just going to call you now|please call me now|we'll call you|I can give you a call/i);
  assert.match(form, /lizzieTyping\(\)/);
  assert.match(form, /noteLizzieStep/);
  assert.match(form, /LIZZIE_IDLE_MS/);
  assert.doesNotMatch(form, /action:"lizzie_call"|acceptLizzieCall|accepted:true/);
  assert.doesNotMatch(form, /leaving===0\) maybeLizzieCall/);
  const savedAt = form.indexOf("Your scorecard is saved");
  const callAt = form.indexOf("maybeLizzieCall(phone,", savedAt);
  assert.ok(savedAt > 0 && callAt > savedAt, "the call offer can open after the scorecard is saved");
  const page = readFileSync(new URL("../fact-find.html", import.meta.url), "utf8");
  assert.match(page, /\.lizzie-call-actions \.btn\{flex:1 1 180px/);
  assert.match(page, /max-width:640px\)\{\.lizzie-call-actions\{flex-direction:column\}/);
  assert.match(form, /el\.id==="front_runner_amount"\|\|el\.id==="frPocketSlider"/);
  assert.match(form, /pocket\.dataset\.pocketSet="1"/);
  assert.equal(applyChip("purpose", "Refinance / repay existing lender", "Refinance").headline, "Refinance");
  assert.equal(applyChip("exit", "Other", "Something else").headline, "Something else");
  assert.equal(planFromTypedHeadline("", "A family gift"), "Other");
  assert.equal(planFromTypedHeadline("Sale of the security property (preferred)", "Sell soon"), "Sale of the security property (preferred)");
  assert.equal(exitNoteShouldOpen({ plan: "Other", alreadyNoted: "", headlineFocused: true }), false);
  assert.equal(exitNoteShouldOpen({ plan: "Other", alreadyNoted: "", headlineFocused: false }), true);
  assert.equal(exitNoteShouldOpen({ plan: "Other", alreadyNoted: "Other", headlineFocused: false }), false);
  assert.match(readFileSync(new URL("../api/factfind.js", import.meta.url), "utf8"), /lizzie_call_preview/);
  assert.match(readFileSync(new URL("../api/factfind.js", import.meta.url), "utf8"), /called: false/);
});

test("a £200,000 request plus £45,000 redemptions repays the simple sum", () => {
  const answers = {
    loan_amount: 200000,
    property_value: 400000,
    first_charge_balance: 100000,
    first_charge_status: "In arrears",
    arrears: "Yes",
    first_charge_arrears_amount: 5000,
    arrears_included_in_balance: "Balance includes arrears",
    second_charges: "Yes",
    second_charge_balance: 40000,
    charge_position: "Second charge — current mortgage stays in place",
    redemption_structure: "Add on top of requested amount",
    legal_buffer: "2000",
    contingency_buffer: "0",
    front_runner: "Yes",
    front_runner_cash_to_borrower: 20000,
  };
  const gross = Math.round(priceNhf(65000).gross);
  const letter = renderRequirementsLetter(answers, { scenarios: renderLoanScenarios(answers, gross), date: "29 November 2026" });
  assert.match(letter, /£200,000 requested \+ £45,000 redemptions = £245,000 facility/);
  assert.match(letter, /In your pocket/);
  const quiet = renderLoanScenarios(answers, null);
  assert.match(quiet, /£247,000/);
  assert.match(quiet, /Redemptions cleared on your behalf: £45,000/);
  assert.equal(quiet.split("Redemptions cleared separately").length - 1, 1);
  assert.doesNotMatch(quiet, /£137,000|£82,854|£220,854/);
  assert.doesNotMatch(letter, /£223,000|£228,000|£220,854/);
});
