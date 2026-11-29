import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CREDIT_BROKER_STATEMENT,
  CREDENTIALS_PATH,
  CREDENTIALS_URL,
  FCA_FRN_LABEL,
  FCA_REGISTER_URL,
  NACFB_CERTIFICATE_PATH,
  NACFB_MEMBER_LABEL,
} from '../lib/ff-trust.js';
import { buildLorModel } from '../lib/lor-report.js';
import { FRONT_RUNNER_STATUS } from '../lib/ff-front-runner.js';

const page = readFileSync(new URL('../fact-find.html', import.meta.url), 'utf8');
const credentials = readFileSync(new URL('../credentials.html', import.meta.url), 'utf8');

function linked(html, label, href) {
  const encoded = href.replace(/&/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const text = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<a[^>]*href="${encoded}"[^>]*>${text}</a>`);
  assert.match(html, pattern, `${label} should link to ${href}`);
}

test('the fact find stamps link the NACFB certificate and the FCA register', () => {
  assert.match(page, /Two marks of trust: Posfin Capital is an /);
  assert.match(page, /Not every broker holds both\./);
  linked(page, NACFB_MEMBER_LABEL, NACFB_CERTIFICATE_PATH);
  linked(page, 'FCA authorised (FRN 913022)', FCA_REGISTER_URL);
  linked(page, FCA_FRN_LABEL, FCA_REGISTER_URL);
  linked(page, 'View NACFB certificate', NACFB_CERTIFICATE_PATH);
  linked(page, 'Credentials', CREDENTIALS_PATH);
  const end = page.slice(page.indexOf('class="risk"'));
  assert.match(end, new RegExp(CREDIT_BROKER_STATEMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(end, new RegExp(FCA_FRN_LABEL));
  assert.match(end, /View NACFB certificate/);
  assert.match(end, /href="\/credentials"/);
  assert.equal(FRONT_RUNNER_STATUS, `${CREDIT_BROKER_STATEMENT} This Front Runner is an unregulated product, so the statutory protections that apply to regulated credit do not apply to it.`);
  assert.doesNotMatch(readFileSync(new URL('../lib/ff-front-runner.js', import.meta.url), 'utf8'), /FCA authorised/i);
});

test('the credentials page repeats the same marks', () => {
  assert.match(credentials, /<h1>Credentials<\/h1>/);
  linked(credentials, NACFB_MEMBER_LABEL, NACFB_CERTIFICATE_PATH);
  linked(credentials, 'FCA authorised (FRN 913022)', FCA_REGISTER_URL);
  linked(credentials, FCA_FRN_LABEL, FCA_REGISTER_URL);
  linked(credentials, 'View NACFB certificate', NACFB_CERTIFICATE_PATH);
  assert.match(credentials, new RegExp(CREDIT_BROKER_STATEMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(credentials, /Posfin Capital Limited is an authorised credit broker and not a lender\./);
  assert.match(credentials, /target="_blank"/);
});

test('the lending options report links to the credentials page', () => {
  const model = buildLorModel({
    snapshot: { address: '1 Test Street', postcode: 'SW1A 1AA', loan_amount: 100000 },
    versionNo: 1, diff: [], reference: 'TEST', createdAt: '2026-11-29',
  });
  assert.equal(model.compliance.ok, true, model.compliance.failures.join(','));
  assert.match(model.text, new RegExp(`Credentials: ${CREDENTIALS_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.doesNotMatch(model.text, /FCA authorised/i);
});
