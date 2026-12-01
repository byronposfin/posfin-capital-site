import test from 'node:test';
import assert from 'node:assert/strict';
import { boardFrom } from '../api/staff-pipeline.js';
import { renderFactFind, renderPipeline } from '../lib/pipeline-html.js';
import {
  composeLiveBoard, factFindView, furtherStage, linkLeadsToCases, stageForMilestone, stageFromRegister,
} from '../lib/pipeline-board.js';
import { selectLeads } from '../lib/pipeline.js';
import { metaStaffEmail, metaTelegramText, metaNotifyConfig } from '../lib/meta-lead-notify.js';
import { rawLeadRow } from '../lib/meta-lead-sheet.js';
import { sendStaffWhatsApp, whatsAppConfig } from '../lib/staff-whatsapp.js';
import { xaiApiKey } from '../lib/xai-key.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');

function lead(overrides) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    full_name: 'Ada Example',
    email: 'ada@example.invalid',
    phone: '+44 7700 900123',
    status: 'new',
    source: 'meta_secured_review',
    created_at: '2026-12-01T09:00:00Z',
    ...overrides,
  };
}

test('a test lead with the same phone stays its own flagged card', () => {
  const cards = selectLeads([
    lead({ id: 'real', full_name: 'Ada Example', source: 'meta_secured_review' }),
    lead({ id: 'probe', full_name: 'Test Lead', source: 'meta_secured_review', email: 'ada@example.invalid' }),
  ], NOW, 60);
  assert.equal(cards.length, 2);
  const probe = cards.find((card) => card.id === 'lead:probe');
  assert.equal(probe.flags.includes('Test lead'), true);
  assert.equal(probe.stage, 'raw_lead');
  assert.equal(cards.find((card) => card.id === 'lead:real').flags.includes('Test lead'), false);
});

test('register cases sit on the live board and a manual move overrides the register stage', () => {
  const board = boardFrom([
    lead({ id: 'meta-new', full_name: 'New Meta Person', email: 'new.meta@example.invalid', phone: '' }),
  ], NOW, 60, 'all', {
    cases: [{
      case_ref: 'PC-100',
      case_label: 'Sample Packaging',
      stage: 'Pre-LOR / packaging',
      status: 'lead',
      owner: 'Byron',
      email: 'pack@example.invalid',
    }],
    placements: [{ card_key: 'case:PC-100', stage: 'parked', manual: true, updated_by: 'Lizzy', updated_at: '2026-12-01T10:00:00Z' }],
  });
  const names = board.columns.flatMap((column) => column.cards).concat(board.parked, board.completed);
  assert.equal(names.some((card) => card.name === 'New Meta Person' && card.stage === 'raw_lead'), true);
  assert.equal(names.some((card) => card.caseRef === 'PC-100' && card.stage === 'parked' && card.manual === true), true);
  assert.equal(board.columns.find((column) => column.id === 'fact_find').cards.some((card) => card.caseRef === 'PC-100'), false);
});

test('one email links a lead onto the case and two matches stay apart', () => {
  const leads = selectLeads([
    lead({ id: 'one', email: 'pack@example.invalid', phone: '', full_name: 'Pack Person' }),
    lead({ id: 'two', email: 'shared@example.invalid', phone: '07700900111', full_name: 'Shared Person' }),
  ], NOW, 60);
  const cases = [
    { id: 'case:PC-1', caseRef: 'PC-1', name: 'Pack', email: 'pack@example.invalid', phone: '', stage: 'fact_find', flags: [], history: [], linked: [], isTest: false, source: 'case-register' },
    { id: 'case:PC-2', caseRef: 'PC-2', name: 'A', email: 'shared@example.invalid', phone: '', stage: 'raw_lead', flags: [], history: [], linked: [], isTest: false, source: 'case-register' },
    { id: 'case:PC-3', caseRef: 'PC-3', name: 'B', email: 'shared@example.invalid', phone: '', stage: 'raw_lead', flags: [], history: [], linked: [], isTest: false, source: 'case-register' },
  ];
  const cards = linkLeadsToCases(leads, cases, []);
  assert.equal(cards.some((card) => card.id === 'lead:one'), false);
  assert.equal(cards.find((card) => card.caseRef === 'PC-1').linked.includes('one'), true);
  const shared = cards.find((card) => card.id === 'lead:two');
  assert.equal(shared.flags.includes('Possible case match — not linked'), true);
});

test('milestones move forward and a manual stage is not a further-stage candidate', () => {
  assert.equal(stageForMilestone('fact_find_completed').stage, 'fact_find');
  assert.equal(stageForMilestone('lor_built').stage, 'fact_find');
  assert.equal(stageForMilestone('lor_sent').stage, 'lor_requested');
  assert.equal(stageForMilestone('terms_received').stage, 'el_issued');
  assert.equal(stageForMilestone('el_sent').stage, 'el_sent');
  assert.equal(stageForMilestone('el_signed').stage, 'el_signed');
  assert.equal(stageForMilestone('valuation_booked').stage, 'el_signed');
  assert.equal(stageForMilestone('valuation_done').stage, 'el_signed');
  assert.equal(stageForMilestone('legals_instructed').stage, 'el_signed');
  assert.equal(stageForMilestone('completion').stage, 'completed');
  assert.equal(stageForMilestone('nope'), null);
  assert.equal(furtherStage('fact_find', 'lor_requested'), 'lor_requested');
  assert.equal(furtherStage('el_signed', 'fact_find'), 'el_signed');
  assert.equal(stageFromRegister({ stage: 'Legals', status: 'active' }).stage, 'el_signed');
  assert.equal(stageFromRegister({ stage: 'Closed', status: 'dormant' }).stage, 'completed');
  const cards = composeLiveBoard({
    leads: [],
    cases: [{ case_ref: 'PC-9', case_label: 'Terms', stage: 'Terms received', status: 'active' }],
    placements: [],
    history: [],
    links: [],
    now: NOW,
    days: 60,
  });
  assert.equal(cards[0].stage, 'el_issued');
});

test('the fact find view marks filled rows and leaves the rest open', () => {
  const view = factFindView({
    full_name: 'Sample Borrower',
    email: 'sample@example.invalid',
    phone: '07700900999',
    raw_answers: { property_value: '250000', loan_purpose: 'Bridge', date_of_birth: '1980-01-02' },
  });
  assert.equal(view.main.find((field) => field.key === 'name').filled, true);
  assert.equal(view.main.find((field) => field.key === 'postcode').filled, false);
  assert.equal(view.open.find((field) => field.key === 'dob').filled, true);
  assert.equal(view.open.find((field) => field.key === 'passport').filled, false);
  const html = renderFactFind(view);
  assert.match(html, /Being filled in/);
  assert.match(html, /Still open/);
  assert.match(html, /Sample Borrower/);
  assert.match(html, /text-decoration:line-through/);
  assert.equal(html.includes('Example only, not a real client'), false);
  const testHtml = renderFactFind(factFindView({ full_name: 'Test Lead', is_test: true }));
  assert.match(testHtml, /Test lead — do not contact/);
});

test('the live board markup can be dragged and still has Move to', () => {
  const html = renderPipeline(
    { columns: [{ id: 'raw_lead', title: 'Raw lead', move: 'Moves when Byron sends the opener', cards: [{ id: 'lead:1', name: 'New Meta Person', stage: 'raw_lead', source: 'supabase-leads', flags: [], history: [] }] }], parked: [], completed: [] },
    { owner: 'all', demo: false, banner: '1 live Supabase cards from 1 rows read.' },
  );
  assert.match(html, /data-kanban="1"/);
  assert.match(html, /draggable="true"/);
  assert.match(html, /Move to/);
  assert.match(html, /id="drag-move"/);
  assert.match(html, /New Meta Person/);
});

test('WhatsApp stays off unless the provider env is set', async () => {
  assert.equal(whatsAppConfig({}).enabled, false);
  assert.equal(whatsAppConfig({ STAFF_WHATSAPP_ENABLED: 'true', STAFF_WHATSAPP_PROVIDER: 'twilio' }).enabled, false);
  let called = false;
  const result = await sendStaffWhatsApp(whatsAppConfig({}), 'hello', async () => { called = true; return { ok: true }; });
  assert.equal(result.outcome, 'disabled');
  assert.equal(called, false);
  const armed = whatsAppConfig({
    STAFF_WHATSAPP_ENABLED: 'true',
    STAFF_WHATSAPP_PROVIDER: 'twilio',
    STAFF_WHATSAPP_TOKEN: 'token',
    STAFF_WHATSAPP_ACCOUNT_SID: 'AC123',
    STAFF_WHATSAPP_FROM: 'whatsapp:+447000000000',
  });
  assert.equal(armed.enabled, true);
  assert.equal(armed.to, '+447376630658');
});

test('meta staff alerts name Byron and flag a test lead', () => {
  const message = metaStaffEmail({ is_test: true, full_name: 'Test Lead', phone: '07700', email: 't@example.invalid' });
  assert.match(message.subject, /^TEST — /);
  assert.match(message.text, /byron|Raw lead|deal flow/i);
  assert.match(metaTelegramText({ full_name: 'Ada', phone: '1', email: 'a@example.invalid' }), /META LEAD/);
  assert.equal(metaNotifyConfig({}).ok, false);
  const row = rawLeadRow(['Created', 'Name', 'Email', 'Phone', 'Notes'], {
    created_at: '2026-12-01', full_name: 'Ada', email: 'a@example.invalid', phone: '1', is_test: false,
  });
  assert.equal(row[1], 'Ada');
  assert.equal(rawLeadRow(['Campaign name only'], { full_name: 'Ada' }), null);
});

test('the xAI key is read from either env name', () => {
  assert.equal(xaiApiKey({ XAI_API_KEY: 'upper' }), 'upper');
  assert.equal(xaiApiKey({ xai_api_key: 'lower' }), 'lower');
  assert.equal(xaiApiKey({ XAI_API_KEY: '', xai_api_key: 'lower' }), 'lower');
  assert.equal(xaiApiKey({}), '');
});
