import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELDS, validate } from '../lib/ff-schema.js';
import { fundsNeededLine } from '../lib/ff-front-runner.js';
import { EXIT_NOTE_HTML, exitStoryHtml, purposeStoryHtml } from '../lib/ff-story.js';
import { SPEECH_LANG, SPEECH_LABEL, SPEECH_TAKE_HINT, bindSpeech, speechButtonHtml } from '../lib/ff-speech.js';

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
  assert.match(page, /speechButtonHtml\(k, f\.max === 1000 \? \{ hint: true \} : undefined\)/);
  assert.equal(validate({ contact_pref: 'Weekends' }, false, false).clean.contact_pref, 'Weekends');
});

test('one-line spoken answers keep 1,000 characters, and the longer boxes say how long a take lasts', () => {
  assert.equal(FIELDS.purpose_headline.max, 1000);
  assert.equal(FIELDS.exit_headline.max, 1000);
  assert.equal(FIELDS.purpose_detail.max, 1000);
  assert.equal(FIELDS.purpose_care.max, 1000);
  assert.equal(FIELDS.purpose_pain.max, 1000);
  assert.equal(FIELDS.exit_detail.max, 1000);
  assert.equal(FIELDS.notes.max, 1000);
  assert.equal(FIELDS.credit_events_details.max, 1000);
  assert.equal(FIELDS.exit_plan_other.max, 500);
  assert.equal(FIELDS.restriction_details.max, 500);
  const thousand = 'x'.repeat(1000);
  assert.equal(thousand.length, 1000);
  const kept = validate({ purpose_headline: thousand, exit_headline: thousand }, false, false);
  assert.equal(kept.clean.purpose_headline, thousand);
  assert.equal(kept.clean.exit_headline, thousand);
  assert.equal(kept.clean.raw_answers.purpose_headline, thousand);
  assert.equal(kept.clean.raw_answers.exit_headline, thousand);
  const cut = validate({ purpose_headline: `${thousand}x`, exit_headline: `${thousand}y` }, false, false);
  assert.equal(cut.clean.purpose_headline, thousand);
  assert.equal(cut.clean.exit_headline, thousand);
  const purpose = purposeStoryHtml();
  const exit = exitStoryHtml();
  assert.match(purpose, /id="purpose_headline" maxlength="1000"/);
  assert.match(exit, /id="exit_headline" maxlength="1000"/);
  assert.doesNotMatch(purpose, /maxlength="160"/);
  assert.doesNotMatch(exit, /maxlength="160"/);
  assert.doesNotMatch(purpose, /tap-speak-hint-purpose_headline/);
  assert.doesNotMatch(exit, /tap-speak-hint-exit_headline/);
  for (const id of ['purpose_detail', 'purpose_care', 'purpose_pain']) {
    assert.match(purpose, new RegExp(`aria-describedby="tap-speak-hint-${id}"`));
    assert.match(purpose, new RegExp(`id="tap-speak-hint-${id}"[^>]*>${SPEECH_TAKE_HINT}`));
    assert.match(purpose, new RegExp(`id="${id}" maxlength="1000"`));
  }
  assert.match(EXIT_NOTE_HTML, /aria-describedby="tap-speak-hint-exit_detail"/);
  assert.match(EXIT_NOTE_HTML, new RegExp(`id="tap-speak-hint-exit_detail"[^>]*>${SPEECH_TAKE_HINT}`));
  assert.match(EXIT_NOTE_HTML, /id="exit_detail" maxlength="1000"/);
  assert.equal(SPEECH_TAKE_HINT, "Up to 30 seconds per take. Just pause once you've finished and it will load in within about three seconds.");
  const hinted = speechButtonHtml('notes', { hint: true });
  assert.match(hinted, /aria-describedby="tap-speak-hint-notes"/);
  assert.match(hinted, /id="tap-speak-hint-notes"/);
  assert.match(hinted, /Up to 30 seconds per take\. Just pause once you've finished and it will load in within about three seconds\./);
  assert.match(hinted, /hidden/);
  const plain = speechButtonHtml('restriction_details');
  assert.doesNotMatch(plain, /tap-speak-hint|Up to 30 seconds/);
  const page = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  assert.match(page, /speechButtonHtml\(k, f\.max === 1000 \? \{ hint: true \} : undefined\)/);
  const style = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  assert.match(style, /\.tap-speak-hint\{[^}]*color:var\(--muted\)/);
  assert.match(style, /@media\(max-width:640px\)\{\.tap-speak-row\{flex-direction:column/);
  assert.match(style, /@media\(max-width:640px\)\{[\s\S]*\.tap-speak-hint\{width:100%;flex:0 1 auto\}/);
});

test('speech buttons stay hidden until the browser can listen', () => {
  assert.match(speechButtonHtml('notes'), /Tap to speak/);
  assert.match(speechButtonHtml('notes'), /hidden/);
  assert.doesNotMatch(speechButtonHtml('notes'), /Up to 30 seconds/);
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
  const hint = { hidden: true };
  const wrap = { hidden: true, querySelector(sel) { return sel === '.tap-speak-hint' ? hint : null; } };
  const hintedButton = {
    dataset: { tapFor: 'purpose_detail' },
    hidden: true,
    classList: { add() {}, remove() {} },
    setAttribute() {},
    addEventListener() {},
    querySelector() { return { textContent: '' }; },
    closest(sel) { return sel === '.tap-speak-wrap' ? wrap : null; },
  };
  const detail = { id: 'purpose_detail', value: '', maxLength: 1000, dispatchEvent() {} };
  bindSpeech({
    getElementById(id) { return id === 'purpose_detail' ? detail : null; },
    querySelectorAll() { return [hintedButton]; },
  }, { webkitSpeechRecognition: FakeRecognition });
  assert.equal(hintedButton.hidden, false);
  assert.equal(wrap.hidden, false);
  assert.equal(hint.hidden, false);
  assert.equal(SPEECH_LANG, 'en-GB');
  assert.equal(SPEECH_LABEL, 'Tap to speak');
});
