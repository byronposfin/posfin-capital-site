import test from "node:test";
import assert from "node:assert/strict";
import { PRODUCT_LABELS, productLabel, scorecardTitle, storedScorecardTitle } from "../lib/ff-product-label.js";
import { validate } from "../lib/ff-schema.js";
import { renderRequirementsLetter } from "../lib/ff-front-runner.js";
import { buildLorModel, lorSnapshot } from "../lib/lor-report.js";

test("one product map names the scorecard, and Front Runner is back-to-back", () => {
  assert.equal(PRODUCT_LABELS.at(-1).id, "main_bridge");
  assert.equal(scorecardTitle({ purpose: "Refinance / repay existing lender" }), "Scorecard — Main Bridge");
  assert.equal(scorecardTitle({
    purpose: "Refinance / repay existing lender",
    exit_plan: "Refinance to a residential mortgage",
  }), "Scorecard — Bank Bridge");
  assert.equal(scorecardTitle({ purpose: "Acquisition finance — larger / corporate transaction" }), "Scorecard — Acquisition");
  assert.equal(scorecardTitle({ purpose: "Auction purchase" }), "Scorecard — Purchase & Refurb");
  assert.equal(scorecardTitle({ purpose: "Development finance / build costs" }), "Scorecard — Development");
  assert.equal(scorecardTitle({ purpose: "Business / working capital" }), "Scorecard — Business Funding");
  assert.equal(scorecardTitle({
    purpose: "Property purchase",
    front_runner: "Yes",
  }), "Scorecard — Back-to-back (Front Runner + Main Bridge)");
  assert.equal(productLabel({}), "Main Bridge");
});

test("the product label is stored and shown to staff", () => {
  const saved = validate({
    purpose: "Refurbishment / works only",
    front_runner: "No",
  }, false, false);
  assert.equal(saved.clean.raw_answers.product_label, "Purchase & Refurb");
  const chosen = validate({
    purpose: "Refinance / repay existing lender",
    front_runner: "Yes",
    loan_amount: 200000,
    property_value: 500000,
  }, false, false);
  assert.equal(chosen.clean.raw_answers.product_label, "Back-to-back (Front Runner + Main Bridge)");
  const letter = renderRequirementsLetter(chosen.clean, { date: "29 November 2026" });
  assert.match(letter, /<h2>Scorecard — Back-to-back \(Front Runner \+ Main Bridge\)<\/h2>/);
  const snap = lorSnapshot({
    lead: { answers: saved.clean },
    subject: { address: "1 Test Street", postcode: "SW1A 1AA" },
    avm: {}, comps: [], portals: {},
  });
  assert.equal(snap.scorecard_title, "Scorecard — Purchase & Refurb");
  const model = buildLorModel({ snapshot: snap, versionNo: 1, diff: [], reference: "TEST", createdAt: "2026-11-29" });
  assert.match(model.text, /Scorecard — Purchase & Refurb/);
  assert.equal(model.compliance.ok, true, model.compliance.failures.join(","));
  const kept = storedScorecardTitle({ raw_answers: { product_label: "Acquisition" }, purpose: "Business / working capital" });
  assert.equal(kept, "Scorecard — Acquisition");
});
