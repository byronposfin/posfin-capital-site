import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELDS, validate } from '../lib/ff-schema.js';

const ready = {
  full_name: 'Alex Example',
  phone: '07700900123',
  email: 'alex@example.com',
  applicant_dob: '1980-04-02',
  property_experience: '2–5 properties',
  ownership: 'Personal name — sole owner',
  asset_type: 'Residential',
  security_address: '1 Test Street',
  security_postcode: 'SW1A 1AA',
  home_same_as_security: 'Yes',
  property_value: 400000,
  bedrooms: '3',
  rental_status: 'Not let',
  property_first_charge_status: 'Current mortgage in term',
  loan_amount: 150000,
  purpose: 'Refinance / repay existing lender',
  timescale: 'Within a month',
  charge_position: 'First charge — replacing/clearing the current lender',
  exit_plan: 'Sale of the security property (preferred)',
  first_charge_status: 'No mortgage',
  second_charges: 'No',
  restrictions: 'No',
  credit_profile: 'Good — minor historic issues only',
  credit_events: 'None — current or previous',
  legal_buffer: '2000',
  contingency_buffer: '0',
  panel_solicitor_opt_in: 'Not sure — discuss on call',
  contact_consent: true,
};

test('a fact find submits with no ai_call_consent and an unticked value is not required', () => {
  assert.equal(FIELDS.ai_call_consent.req, undefined);
  assert.equal(FIELDS.ai_call_consent.t, 'bool');
  assert.equal(FIELDS.contact_consent.req, 1);

  const omitted = validate(ready, true, false);
  assert.equal(omitted.errors.ai_call_consent, undefined);
  assert.equal(omitted.clean.ai_call_consent, undefined);
  assert.deepEqual(omitted.errors, {});

  const unticked = validate({ ...ready, ai_call_consent: false }, true, false);
  assert.equal(unticked.errors.ai_call_consent, undefined);
  assert.equal(unticked.clean.ai_call_consent, false);
  assert.deepEqual(unticked.errors, {});

  const kept = validate({ ...ready, ai_call_consent: true }, true, false);
  assert.equal(kept.clean.ai_call_consent, true);
  assert.equal(kept.errors.ai_call_consent, undefined);

  assert.equal(validate({ ...ready, contact_consent: false }, true, false).errors.contact_consent, 'Required');
  assert.equal(validate({ ...ready, credit_events: '' }, true, false).errors.credit_events, 'Required');
  assert.equal(validate({ ...ready, exit_plan: '' }, true, false).errors.exit_plan, 'Required');
});

test('the borrower fact find does not render the Lizzie call pop-up or the AI-call consent box', () => {
  const form = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  const story = readFileSync(new URL('../lib/ff-story.js', import.meta.url), 'utf8');
  const shown = form + page + story;
  assert.match(form, /LIZZIE_INTRO_HTML/);
  assert.match(form, /contact_consent/);
  assert.match(story, /I'm Lizzie, I'll guide you through this/);
  assert.doesNotMatch(shown, /id="lizzieCall"|lizzieCallYes|lizzieCallNo|LIZZIE_CALL_HTML|LIZZIE_CALL_LINE/);
  assert.doesNotMatch(shown, /Yes, please call me now|give you a call now|I'm happy for Lizzie|Call Lizzy now/);
  assert.doesNotMatch(form + story, /tel:\+447365587773/);
  assert.doesNotMatch(form, /ai_call_consent|maybeLizzieCall|armLizzieIdle|action:"lizzie_call"/);
  const steps = form.slice(form.indexOf('const STEPS = ['), form.indexOf('STEPS[1].f.push'));
  assert.doesNotMatch(steps, /ai_call_consent/);
  assert.match(steps, /contact_consent/);
});
