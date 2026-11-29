import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../lib/ff-schema.js';
import { assetLiabilitySeed } from '../lib/ff-properties.js';
import { PORTFOLIO_CHOICES, createPropertyEditor, portfolioSelection } from '../lib/ff-properties-ui.js';

test('the portfolio question stores a count and drops additional property details', () => {
  const input = {
    total_properties_owned: '8',
    security_address: 'Primary synthetic',
    security_postcode: 'sw1a1aa',
    additional_properties: [{ address: 'Synthetic additional property', postcode: 'sw6 5aa', property_value: '£500,000' }],
  };
  const saved = validate(input, false, true);
  assert.equal(saved.errors.additional_properties, undefined);
  assert.equal(saved.errors.prop_0_postcode, undefined);
  assert.equal(saved.clean.total_properties_owned, 8);
  assert.equal(saved.clean.additional_properties, undefined);
  const again = validate(JSON.parse(JSON.stringify(saved.clean)), true, true);
  assert.equal(again.clean.total_properties_owned, 8);
  assert.equal(again.clean.additional_properties, undefined);
  const seed = assetLiabilitySeed(saved.clean);
  assert.equal(seed.properties.length, 1);
  assert.equal(seed.total_properties_owned, 8);
});

test('a resumed count above five is kept until a portfolio button replaces it', () => {
  assert.deepEqual(PORTFOLIO_CHOICES.map((row) => row[1]), ['0 - This is my first', '1', '2', '3', '4', '5+']);
  assert.equal(PORTFOLIO_CHOICES[0][0], '0');
  assert.equal(PORTFOLIO_CHOICES[5][0], '5');
  assert.deepEqual(portfolioSelection(8), { value: '', preserve: '8' });
  assert.deepEqual(portfolioSelection('0'), { value: '0', preserve: '' });
  assert.deepEqual(portfolioSelection('3'), { value: '3', preserve: '' });
  const hidden = { value: '', dataset: {} };
  const radios = PORTFOLIO_CHOICES.map(([value]) => ({ value, checked: false, addEventListener() {} }));
  const editor = createPropertyEditor({
    innerHTML: '',
    querySelector(sel) { return sel === '#total_properties_owned' ? hidden : null; },
    querySelectorAll() { return radios; },
  });
  editor.fill({ total_properties_owned: 8 });
  assert.equal(editor.collect().total_properties_owned, '8');
  delete hidden.dataset.preserve;
  hidden.value = '3';
  assert.equal(editor.collect().total_properties_owned, '3');
  const source = readFileSync(new URL('../lib/ff-properties-ui.js', import.meta.url), 'utf8');
  assert.match(source, /0 - This is my first/);
  assert.doesNotMatch(source, /<select/);
});

test('a blank portfolio count is not stored and a bad count is rejected', () => {
  assert.equal(validate({}, false, true).clean.total_properties_owned, undefined);
  assert.equal(validate({ total_properties_owned: 'lots' }, false, true).errors.total_properties_owned, 'Enter the number owned, or leave blank if unsure.');
});

test('the security postcode is asked once and later steps do not collect another', () => {
  const form = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  const portfolio = readFileSync(new URL('../lib/ff-properties-ui.js', import.meta.url), 'utf8');
  assert.equal(form.split('["security_postcode"').length - 1, 1);
  assert.doesNotMatch(portfolio, /postcode|find-address|additional_properties|Add property/i);
  const afterProperty = form.slice(form.indexOf('The loan'));
  assert.doesNotMatch(afterProperty, /id="security_postcode"/);
});
