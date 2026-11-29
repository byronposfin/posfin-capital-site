import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../lib/ff-schema.js';
import { fundsNeededLine } from '../lib/ff-front-runner.js';
import { EXIT_NOTE_HTML, exitStoryHtml, purposeStoryHtml } from '../lib/ff-story.js';
import { SPEECH_LANG, SPEECH_LABEL, bindSpeech, speechButtonHtml } from '../lib/ff-speech.js';

test('button choices keep the stored values the rest of the form already uses', () => {
  const saved = validate({
    bedrooms: '6+',
    bathrooms: '5+',
    reception_rooms: '4+',
    parking: 'On-street',
    parking_spaces: '4+',
    timescale: 'Within two weeks',
    property_first_charge_status: 'Current mortgage in term',
    property_tenure: 'Leasehold',
    lease_years_remaining: '82',
  }, false, false);
  assert.equal(saved.clean.bedrooms, '5+');
  assert.equal(saved.clean.bathrooms, '4+');
  assert.equal(saved.clean.reception_rooms, '3+');
  assert.equal(saved.clean.parking, 'On street');
  assert.equal(saved.clean.parking_spaces, '3+');
  assert.equal(saved.clean.timescale, 'Within 2 weeks');
  assert.equal(fundsNeededLine(saved.clean.timescale), 'Funds needed: Within 2 weeks');
  assert.equal(saved.clean.property_first_charge_status, 'Current mortgage in term');
  assert.equal(saved.clean.lease_years_remaining, 82);
  const flexible = validate({ timescale: 'Flexible / no immediate pressure' }, false, false);
  assert.equal(flexible.clean.timescale, 'Flexible — no immediate pressure');
  const none = validate({ parking: 'None' }, false, false);
  assert.equal(none.clean.parking, undefined);
});

test('the exit note is a skippable pop-up and the old next step is gone', () => {
  const story = exitStoryHtml();
  assert.match(story, /How will the loan be repaid/);
  assert.doesNotMatch(story, /story-next|Anything else about the exit/);
  assert.match(EXIT_NOTE_HTML, /id="exit_detail"/);
  assert.match(EXIT_NOTE_HTML, /id="exitNoteSkip"/);
  assert.match(EXIT_NOTE_HTML, /id="exitNoteContinue"/);
  assert.match(EXIT_NOTE_HTML, /data-tap-for="exit_detail"/);
  assert.match(purposeStoryHtml(), /data-tap-for="purpose_headline"/);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /openExitNote/);
  assert.match(page, /includes_farmland"\?"No"/);
  assert.match(page, /second_charges: pair\(\["Yes", "No"\]\)/);
  assert.doesNotMatch(page, /second_charges"\|\|k==="restrictions"/);
  const yes = validate({ second_charges: 'Yes', second_charge_provider: 'Barclays', second_charge_balance: 40000 }, false, false);
  assert.equal(yes.clean.second_charges, 'Yes');
  assert.equal(yes.clean.second_charge_balance, 40000);
  const no = validate({ second_charges: 'No', second_charge_balance: 40000, second_charge_provider: 'Barclays' }, false, false);
  assert.equal(no.clean.second_charges, 'No');
  assert.equal(no.clean.second_charge_balance, 0);
  assert.equal(no.clean.second_charge_provider, undefined);
  assert.match(page, /first_charge_status: pair\(CHARGE_STATUS\)/);
  assert.match(page, /restrictions: pair\(\["Yes", "No"\]\)/);
  assert.doesNotMatch(page, /redemption_structure: pair/);
  const arrears = validate({ first_charge_status: 'In arrears', first_charge_arrears_amount: 5000, first_charge_balance: 100000 }, false, false);
  assert.equal(arrears.clean.first_charge_status, 'In arrears');
  assert.equal(arrears.clean.first_charge_arrears_amount, 5000);
  const clear = validate({ first_charge_status: 'No mortgage', first_charge_balance: 100000, first_charge_arrears_amount: 5000 }, false, false);
  assert.equal(clear.clean.first_charge_balance, 0);
  assert.equal(clear.clean.first_charge_arrears_amount, 0);
  const restricted = validate({ restrictions: 'Yes', restriction_details: 'A restriction is noted.' }, false, false);
  assert.equal(restricted.clean.restriction_details, 'A restriction is noted.');
  const open = validate({ restrictions: 'No', restriction_details: 'Stale' }, false, false);
  assert.equal(open.clean.restriction_details, undefined);
  const redeemed = validate({ redemption_structure: 'Not sure — discuss on call' }, false, false);
  assert.equal(redeemed.clean.redemption_structure, 'Add on top of requested amount');
  assert.equal(redeemed.errors.redemption_structure, undefined);
  assert.equal(validate({}, false, false).clean.redemption_structure, 'Add on top of requested amount');
  assert.match(page, /id="redemption_note"/);
  assert.match(page, /Mandatory redemptions \(second charges and arrears\) are added on top/);
  assert.match(page, /legal_buffer: moneyChoice/);
  assert.match(page, /contingency_buffer: moneyChoice/);
  assert.match(page, /panel_solicitor_opt_in: pair/);
  assert.match(page, /id="legal_buffer_zero"/);
  assert.match(page, /id="legal_buffer_unsure"/);
  assert.match(page, /missed_payments: pair\(\["None", "One", "Two or more", "No mortgage during this period", "Not sure"\]\)/);
  assert.doesNotMatch(page, /credit_profile: pair|credit_events: pair/);
  assert.equal(validate({ missed_payments: 'Two or more' }, false, false).clean.missed_payments, 'Two or more');
  assert.match(page, /contact_pref: pair\(O\.contact_pref\)/);
  assert.match(page, /speechButtonHtml\(k\)/);
  assert.equal(validate({ contact_pref: 'Weekends' }, false, false).clean.contact_pref, 'Weekends');
});

test('speech buttons stay hidden until the browser can listen', () => {
  assert.match(speechButtonHtml('notes'), /Tap to speak/);
  assert.match(speechButtonHtml('notes'), /hidden/);
  const button = { dataset: { tapFor: 'notes' }, hidden: true, classList: { add() {}, remove() {} }, setAttribute() {}, addEventListener() {}, querySelector() { return { textContent: '' }; } };
  const field = { id: 'notes', value: 'Hello', maxLength: 20, dispatchEvent() {} };
  const doc = {
    getElementById(id) { return id === 'notes' ? field : null; },
    querySelectorAll() { return [button]; },
  };
  assert.deepEqual(bindSpeech(doc, {}), { supported: false, bound: 0 });
  assert.equal(button.hidden, true);
  let started = 0;
  class FakeRecognition {
    start() { started += 1; }
    stop() {}
  }
  const bound = bindSpeech(doc, { webkitSpeechRecognition: FakeRecognition });
  assert.equal(bound.supported, true);
  assert.equal(bound.bound, 1);
  assert.equal(button.hidden, false);
  assert.equal(SPEECH_LANG, 'en-GB');
  assert.equal(SPEECH_LABEL, 'Tap to speak');
});
