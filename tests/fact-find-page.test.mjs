import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageLabel, scrollMotion, stepScrollTop, topChromeOffset } from '../lib/ff-page.js';

const NAMES = ['You', 'Property', 'Loan', 'Existing borrowing', 'Credit & consent'];

test('the page indicator counts whatever step list it is given', () => {
  const steps = NAMES.map((name) => ({ name }));
  assert.equal(pageLabel(0, steps), 'Page 1 of 5 · You');
  assert.equal(pageLabel(1, steps), 'Page 2 of 5 · Property');
  assert.equal(pageLabel(2, steps), 'Page 3 of 5 · Loan');
  assert.equal(pageLabel(3, steps), 'Page 4 of 5 · Existing borrowing');
  assert.equal(pageLabel(4, steps), 'Page 5 of 5 · Credit & consent');
  assert.equal(pageLabel(1, steps.slice(0, 3)), 'Page 2 of 3 · Property');
  assert.equal(pageLabel(8, steps.slice(0, 4)), 'Page 4 of 4 · Existing borrowing');
  assert.equal(pageLabel(-3, steps), 'Page 1 of 5 · You');
  assert.equal(pageLabel(0, [{ t: 'The property' }]), 'Page 1 of 1 · The property');
  assert.equal(pageLabel(0, [{ name: '', t: '' }]), 'Page 1 of 1');
  assert.equal(pageLabel('nope', []), 'Page 1 of 1');
});

test('step changes scroll below sticky chrome and skip motion when asked', () => {
  assert.equal(scrollMotion(false), 'smooth');
  assert.equal(scrollMotion(true), 'auto');
  const chrome = topChromeOffset([
    { position: 'static', top: 0, bottom: 72 },
    { position: 'fixed', top: 0, bottom: 42, hidden: true },
    { position: 'fixed', top: 0, bottom: 42 },
    { position: 'sticky', top: 0, bottom: 110 },
    { position: 'fixed', top: 640, bottom: 696 },
  ]);
  assert.equal(chrome, 110);
  assert.equal(topChromeOffset([{ position: 'sticky', top: 80, bottom: 140 }]), 0);
  assert.equal(stepScrollTop({ indicatorTop: 900, scrollY: 400, chrome, gap: 12 }), 1178);
  assert.equal(stepScrollTop({ indicatorTop: 4, scrollY: 0, chrome: 40, gap: 12 }), 0);
});

test('each fact-find step shows its page and continue or back scrolls to it', () => {
  const js = readFileSync(new URL('../fact-find.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
  const steps = js.slice(js.indexOf('const STEPS = ['), js.indexOf('STEPS[1].f.push'));
  const names = [...steps.matchAll(/name:"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(names, NAMES);
  assert.equal(pageLabel(1, names.map((name) => ({ name }))), 'Page 2 of 5 · Property');
  assert.match(js, /pageLabel\(step, STEPS\)/);
  assert.match(js, /STEPS\.length-1/);
  assert.match(js, /setAttribute\("aria-live","polite"\)/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /function scrollStepIntoView/);
  assert.match(js, /scrollRestoration="manual"/);
  assert.match(html, /\.page-indicator\{[^}]*var\(--navy-900\)/);
  assert.match(html, /\.page-indicator\{[^}]*var\(--teal-500\)/);
  assert.match(html, /\.page-indicator\{[^}]*font:700 16px/);
  const cont = js.slice(js.indexOf('$("#next").addEventListener'), js.indexOf('$("#back").addEventListener'));
  assert.match(cont, /scrollStepIntoView\(\)/);
  assert.doesNotMatch(cont, /scrollTo\(\{top:0/);
  const back = js.slice(js.indexOf('function goBack'), js.indexOf('const lizzieStepVisits'));
  assert.match(back, /scrollStepIntoView\(\)/);
  assert.doesNotMatch(back, /scrollTo\(\{top:0/);
  const saved = js.indexOf('Your scorecard is saved');
  assert.ok(js.indexOf('window.scrollTo({top:0,behavior:"smooth"})', saved) > saved);
});
