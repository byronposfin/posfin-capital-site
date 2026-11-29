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
