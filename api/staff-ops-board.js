import { readCookie, readFields, redirect, sendHtml, sendJson, setPrivate, writeStaffCookie } from '../lib/case-http.js';
import { establishSession, sessionAllows } from '../lib/cockpit-store.js';
import { supabaseAccessToken, staffActorFromToken } from '../lib/staff-auth.js';
import {
  fixtureRows, londonMorning, mayWrite, presentBoard, stageWrite, taskPatch, tomorrowDate,
} from '../lib/ops-board.js';
import { loadLive, writeRow } from '../lib/ops-board-store.js';
import { noticeText, renderBoard, renderLogin, renderTasks, taskJson } from '../lib/ops-board-html.js';
import { ICON_192, ICON_512 } from '../lib/ops-board-icons.js';

const SW = `self.addEventListener('install',function(event){self.skipWaiting();});
self.addEventListener('activate',function(event){event.waitUntil(self.clients.claim());});
self.addEventListener('fetch',function(event){event.respondWith(fetch(event.request));});
`;

const MANIFEST = {
  name: 'Posfin tasks',
  short_name: 'Tasks',
  start_url: '/staff/cockpit/tasks',
  scope: '/staff/cockpit/',
  display: 'standalone',
  background_color: '#F6F4EF',
  theme_color: '#1C184F',
  icons: [
    { src: '/staff/cockpit/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/staff/cockpit/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  ],
};

let fixture = null;

function fixtureState(reset) {
  if (reset || !fixture) fixture = structuredClone(fixtureRows());
  return fixture;
}

function viewOf(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const query = { ...(req.query || {}), ...Object.fromEntries(url.searchParams) };
  if (query.view === 'icon' && String(query.size) === '512') return 'icon512';
  if (query.view === 'icon') return 'icon192';
  if (query.view) return String(query.view);
  if (url.pathname.endsWith('/tasks')) return 'tasks';
  if (url.pathname.endsWith('/manifest.webmanifest')) return 'manifest';
  if (url.pathname.endsWith('/sw.js')) return 'sw';
  if (url.pathname.endsWith('icon-512.png')) return 'icon512';
  if (url.pathname.endsWith('icon-192.png')) return 'icon192';
  return 'board';
}

function sendAsset(res, status, type, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(body);
}

function stageTitles(board) {
  const titles = new Map();
  for (const column of (board.columns || []).concat(board.unstaged || [])) {
    for (const card of column.cards || []) titles.set(card.id, column.title);
  }
  for (const task of board.tasks || []) {
    const key = task.caseId ? `case:${task.caseId}` : (task.leadId ? `lead:${task.leadId}` : '');
    task.stageTitle = titles.get(key) || '';
  }
  return board;
}

function findCard(board, id) {
  const columns = (board.columns || []).concat(board.unstaged || []);
  for (const column of columns) {
    const card = (column.cards || []).find((item) => item.id === id);
    if (card) return card;
  }
  return null;
}

function applyFixture(action, fields) {
  const state = fixtureState(false);
  const board = stageTitles(presentBoard(state));
  if (action === 'move') {
    const card = findCard(board, String(fields.card || ''));
    const decision = stageWrite(card, String(fields.to || ''));
    if (!decision.ok) return decision.error === 'missing' ? 'missing' : 'unsupported';
    if (!decision.patch) return 'saved';
    const rows = card.source === 'lead' ? state.leads : state.cases;
    const row = rows.find((item) => String(item.id) === card.recordId);
    if (!row) return 'missing';
    row.stage = decision.patch.stage;
    return 'saved';
  }
  const task = (board.tasks || []).find((item) => item.id === String(fields.task || ''));
  if (!task) return 'missing';
  const due = fields.due ? londonMorning(String(fields.due)) : '';
  const decision = taskPatch(task, action, { due, now: new Date().toISOString(), actor: 'Preview' });
  if (!decision.ok) return decision.error === 'date' ? 'date' : 'unsupported';
  const rows = task.source === 'public' ? state.publicTasks : state.pipelineTasks;
  const row = rows.find((item) => String(item.id) === task.recordId);
  if (!row || !decision.patch) return row ? 'saved' : 'missing';
  Object.assign(row, decision.patch);
  if (action === 'done') row.status = 'done';
  return 'saved';
}

async function actorFor(session, env, deps) {
  const access = supabaseAccessToken(session);
  if (!access) return { ok: false };
  return staffActorFromToken(access, { ...deps, env });
}

async function modelFor(req, env, deps, session) {
  const fixtureOn = String(env.OPS_BOARD_FIXTURE || '') === '1';
  const access = supabaseAccessToken(session);
  const actor = access ? await actorFor(session, env, deps) : { ok: false };
  const canWrite = fixtureOn || mayWrite(actor);
  let blocked = '';
  let loadedPartial = false;
  let board;
  if (fixtureOn) {
    board = stageTitles(presentBoard(fixtureState(false)));
    blocked = 'fixture';
  } else {
    const loaded = await loadLive(env, deps.fetch || fetch, access);
    board = stageTitles(loaded.board);
    blocked = loaded.blocked;
    loadedPartial = loaded.partial === true;
  }
  const bannerParts = [];
  const counts = `${board.columns.reduce((sum, column) => sum + column.cards.length, 0) + (board.unstaged?.cards.length || 0)} cases and leads. ${(board.tasks || []).length} outstanding tasks.`;
  if (blocked === 'fixture') bannerParts.push('Fixture preview. These cards are not live client rows.');
  else if (blocked && loadedPartial) bannerParts.push(`${counts} ${blocked}. Those lists are empty because that read failed. Nothing was written.`);
  else if (blocked) bannerParts.push(`Live Supabase data was not read (${blocked}). Nothing was written.`);
  else bannerParts.push(counts);
  const notice = noticeText(String((req.query && req.query.notice) || new URL(req.url || '/', 'http://localhost').searchParams.get('notice') || ''));
  if (notice) bannerParts.unshift(notice);
  return {
    board,
    tasks: board.tasks,
    mark: board.mark,
    canWrite,
    tomorrow: tomorrowDate(),
    banner: bannerParts.join(' '),
    actor,
  };
}

function back(view, notice) {
  const path = view === 'tasks' ? '/staff/cockpit/tasks' : '/staff/cockpit/board';
  return notice ? `${path}?notice=${encodeURIComponent(notice)}` : path;
}

async function handleWrite(fields, view, session, env, deps) {
  const fixtureOn = String(env.OPS_BOARD_FIXTURE || '') === '1';
  const actor = await actorFor(session, env, deps);
  if (!fixtureOn && !mayWrite(actor)) return redirectTo(view, 'refused');
  const action = String(fields.action || '');
  if (fixtureOn) return redirectTo(view, applyFixture(action, fields));
  const loaded = await loadLive(env, deps.fetch || fetch, supabaseAccessToken(session));
  if (loaded.blocked) return redirectTo(view, 'not_written');
  const board = stageTitles(loaded.board);
  if (action === 'move') {
    const card = findCard(board, String(fields.card || ''));
    const decision = stageWrite(card, String(fields.to || ''));
    if (!decision.ok) return redirectTo(view, decision.error === 'missing' ? 'missing' : 'unsupported');
    if (!decision.patch) return redirectTo(view, 'saved');
    const written = await writeRow(env, deps.fetch || fetch, supabaseAccessToken(session), card.source, card.recordId, decision.patch);
    return redirectTo(view, written.ok ? 'saved' : 'not_written');
  }
  const task = (board.tasks || []).find((item) => item.id === String(fields.task || ''));
  if (!task) return redirectTo(view, 'missing');
  const due = fields.due ? londonMorning(String(fields.due)) : '';
  const name = actor.seat?.name || actor.email || 'staff';
  const decision = taskPatch(task, action, { due, now: new Date().toISOString(), actor: name });
  if (!decision.ok) return redirectTo(view, decision.error === 'date' ? 'date' : 'unsupported');
  const written = await writeRow(env, deps.fetch || fetch, supabaseAccessToken(session), task.source, task.recordId, decision.patch);
  return redirectTo(view, written.ok ? 'saved' : 'not_written');
}

function redirectTo(view, notice) {
  return { redirect: back(view, notice) };
}

export async function handleOpsBoard(req, res, deps = {}) {
  const view = viewOf(req);
  if (view === 'manifest') {
    sendAsset(res, 200, 'application/manifest+json; charset=utf-8', JSON.stringify(MANIFEST));
    return;
  }
  if (view === 'sw') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Service-Worker-Allowed', '/staff/cockpit/');
    res.end(SW);
    return;
  }
  if (view === 'icon192' || view === 'icon512') {
    const body = Buffer.from(view === 'icon512' ? ICON_512 : ICON_192, 'base64');
    sendAsset(res, 200, 'image/png', body);
    return;
  }
  setPrivate(res);
  const env = deps.env || process.env;
  const path = view === 'tasks' ? '/staff/cockpit/tasks' : '/staff/cockpit/board';
  try {
    if (req.method === 'POST') {
      const fields = await readFields(req);
      if (fields.action === 'logout') {
        writeStaffCookie(res, req, '', 0);
        return redirect(res, path);
      }
      if (!fields.action) {
        const login = await establishSession({ email: fields.email, password: fields.password }, { ...deps, env });
        if (!login.ok) return sendHtml(res, 401, renderLogin(path, 'That email or password was not accepted.'));
        writeStaffCookie(res, req, login.session);
        return redirect(res, path);
      }
      const session = readCookie(req, 'pf_staff');
      if (!session || !await sessionAllows(session, { ...deps, env })) return sendHtml(res, 401, renderLogin(path));
      const result = await handleWrite(fields, view, session, env, deps);
      return redirect(res, result.redirect);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendHtml(res, 405, renderLogin(path, 'Open this page in a browser.'));
    const session = readCookie(req, 'pf_staff');
    if (!session || !await sessionAllows(session, { ...deps, env })) return sendHtml(res, 401, renderLogin(path));
    const model = await modelFor(req, env, deps, session);
    if (view === 'tasks' && new URL(req.url || '/', 'http://localhost').searchParams.get('format') === 'json') {
      return sendJson(res, 200, taskJson(model));
    }
    const html = view === 'tasks' ? renderTasks(model) : renderBoard(model);
    return sendHtml(res, 200, html);
  } catch (error) {
    console.error('[ops-board]', error.code || 'ops_board_failed');
    return sendHtml(res, 503, renderLogin(path, 'The board is temporarily unavailable.'));
  }
}

export default function handler(req, res) {
  return handleOpsBoard(req, res, {});
}

export function resetFixture() {
  fixture = null;
}
