import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CASE_WRITE, LEAD_WRITE, columnForStage, fixtureRows, londonMorning, mayWrite,
  presentBoard, stageWrite, taskPatch, tomorrowDate,
} from '../lib/ops-board.js';
import { renderBoard, renderTasks } from '../lib/ops-board-html.js';
import { handleOpsBoard, resetFixture } from '../api/staff-ops-board.js';
import { loadLive } from '../lib/ops-board-store.js';

test('known stage values land on the eleven columns and everything else is unstaged', () => {
  assert.equal(columnForStage('lead', 'LOR'), 'lor');
  assert.equal(columnForStage('lead', 'Pre-LOR'), 'pre_lor');
  assert.equal(columnForStage('lead', 'EL Signed'), 'el_signed');
  assert.equal(columnForStage('lead', 'Completed'), 'completed');
  assert.equal(columnForStage('lead', ''), 'unstaged');
  assert.equal(columnForStage('lead', 'factfind_complete'), 'unstaged');
  assert.equal(columnForStage('lead', 'EL Offered'), 'unstaged');
  assert.equal(columnForStage('case', 'legals'), 'legals');
  assert.equal(columnForStage('case', 'terms_received'), 'terms');
  assert.equal(columnForStage('case', 'terms_issued'), 'terms');
  assert.equal(columnForStage('case', 'completed'), 'completed');
  assert.equal(columnForStage('case', 'packaging'), 'unstaged');
  assert.equal(columnForStage('case', 'placement'), 'unstaged');
  assert.equal(columnForStage('case', 'application'), 'unstaged');
  assert.equal(columnForStage('case', 'completion_pending'), 'unstaged');
  assert.equal(columnForStage('case', 'enquiry'), 'unstaged');
});

test('a drop writes only a single legal stored value', () => {
  const board = presentBoard(fixtureRows());
  const legals = board.columns.find((column) => column.id === 'legals').cards[0];
  const packaging = board.unstaged.cards.find((card) => card.rawStage === 'packaging');
  const lor = board.columns.find((column) => column.id === 'lor').cards[0];
  assert.equal(legals.urgent, true);
  assert.equal(stageWrite(legals, 'completed').patch.stage, 'completed');
  assert.equal(stageWrite(packaging, 'lor').error, 'unsupported');
  assert.equal(stageWrite(packaging, 'legals').patch.stage, 'legals');
  assert.equal(stageWrite(lor, 'terms').error, 'unsupported');
  assert.equal(LEAD_WRITE.lor, 'LOR');
  assert.equal(CASE_WRITE.terms, undefined);
  assert.equal(mayWrite({ role: 'principal' }), true);
  assert.equal(mayWrite({ role: 'case_owner' }), false);
});

test('task done and snooze patches match the live columns', () => {
  const board = presentBoard(fixtureRows());
  const urgent = board.tasks.find((task) => task.urgent);
  const approval = board.tasks.find((task) => task.byron);
  assert.equal(board.tasks[0].id, urgent.id);
  assert.deepEqual(taskPatch(urgent, 'done', { now: '2026-12-02T09:00:00.000Z', actor: 'Byron Hill' }).patch, {
    status: 'done',
    completed_at: '2026-12-02T09:00:00.000Z',
    completed_by: 'Byron Hill',
  });
  const due = londonMorning(tomorrowDate(new Date('2026-12-02T12:00:00Z')), new Date('2026-12-02T12:00:00Z'));
  assert.match(due, /^2026-12-03T09:00:00/);
  const snooze = taskPatch(approval, 'snooze', { due });
  assert.equal(snooze.patch.due_at, due);
  assert.equal(snooze.patch.chase_at, due);
  assert.equal(taskPatch(approval, 'snooze', { due: '' }).error, 'date');
});

test('the board and the phone list render fixture rows without example-case copy', () => {
  const board = presentBoard(fixtureRows());
  const model = { board, tasks: board.tasks, mark: board.mark, canWrite: true, tomorrow: '2026-12-03', banner: 'Fixture preview.' };
  const kanban = renderBoard(model);
  const list = renderTasks(model);
  assert.match(kanban, /Stage board/);
  assert.match(kanban, /Fixture legals file/);
  assert.match(kanban, /data-column="unstaged"/);
  assert.match(kanban, /Fixture packaging file/);
  assert.match(kanban, /Urgent/);
  assert.match(kanban, /Stale/);
  assert.doesNotMatch(kanban, /Example case/);
  assert.match(list, /manifest/);
  assert.match(list, /serviceWorker/);
  assert.match(list, /Mark done/);
  assert.match(list, /Call the blank-stage lead/);
  assert.match(list, /Outstanding tasks/);
});

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name] = value; },
    getHeader(name) { return this.headers[name]; },
    end(payload) { this.body = payload || ''; },
  };
}

test('a signed-in fixture session can mark a task done and the row leaves the list', async () => {
  resetFixture();
  const env = {
    OPS_BOARD_FIXTURE: '1',
    COCKPIT_SOURCE: 'preview',
    COCKPIT_AUTH: 'preview',
    COCKPIT_PREVIEW_PASSWORD: 'preview-desk',
  };
  const login = mockRes();
  await handleOpsBoard({
    method: 'POST',
    url: '/staff/cockpit/tasks',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: { email: '', password: 'preview-desk' },
  }, login, { env });
  assert.equal(login.statusCode, 303);
  const cookie = String(login.headers['Set-Cookie'] || '');
  assert.match(cookie, /pf_staff=/);
  const token = decodeURIComponent(cookie.split(';')[0].split('=').slice(1).join('='));
  const before = mockRes();
  await handleOpsBoard({
    method: 'GET',
    url: '/staff/cockpit/tasks',
    headers: { cookie: `pf_staff=${encodeURIComponent(token)}` },
  }, before, { env });
  assert.equal(before.statusCode, 200);
  assert.match(before.body, /Call the blank-stage lead/);
  const done = mockRes();
  await handleOpsBoard({
    method: 'POST',
    url: '/staff/cockpit/tasks',
    headers: { cookie: `pf_staff=${encodeURIComponent(token)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: { action: 'done', task: 'public:66666666-6666-4666-8666-666666666666' },
  }, done, { env });
  assert.equal(done.statusCode, 303);
  assert.match(done.headers.Location, /notice=saved/);
  const after = mockRes();
  await handleOpsBoard({
    method: 'GET',
    url: '/staff/cockpit/tasks?notice=saved',
    headers: { cookie: `pf_staff=${encodeURIComponent(token)}` },
  }, after, { env });
  assert.doesNotMatch(after.body, /Call the blank-stage lead/);
  assert.match(after.body, /Saved/);
  const manifest = mockRes();
  await handleOpsBoard({ method: 'GET', url: '/staff/cockpit/manifest.webmanifest' }, manifest, { env });
  const parsed = JSON.parse(manifest.body);
  assert.equal(parsed.display, 'standalone');
  assert.equal(parsed.start_url, '/staff/cockpit/tasks');
  assert.equal(parsed.icons.length, 2);
});

test('a failed table is named when the other tables return rows', async () => {
  const env = {
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    SUPABASE_URL: 'https://vgflcrfaudrvrdmxjdtl.supabase.co',
  };
  const fetchImpl = async (url) => {
    const target = String(url);
    if (target.includes('/case_register')) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => [] };
  };
  const loaded = await loadLive(env, fetchImpl, '');
  assert.equal(loaded.partial, true);
  assert.match(loaded.blocked, /cases read failed \(500\)/);
  assert.equal(loaded.board.columns.length, 11);
});

test('an empty task list still has a mark the phone page can compare', () => {
  const board = presentBoard({});
  assert.equal(board.mark, 'none');
  const html = renderTasks({ board, tasks: [], mark: board.mark, canWrite: false, tomorrow: '2026-12-03', banner: '' });
  assert.match(html, /data-mark="none"/);
  assert.match(html, /typeof data.mark==='string'/);
});

test('vercel routes the board, the task list and the install files ahead of the cockpit', () => {
  const vercel = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  const board = vercel.indexOf('/staff/cockpit/board');
  const tasks = vercel.indexOf('/staff/cockpit/tasks');
  const cockpit = vercel.indexOf('"/staff/cockpit"');
  assert.ok(board > 0 && board < cockpit);
  assert.ok(tasks > 0 && tasks < cockpit);
  assert.match(vercel, /staff-ops-board\?view=manifest/);
  assert.match(vercel, /staff-ops-board\?view=sw/);
});
