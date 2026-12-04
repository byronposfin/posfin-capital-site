// Staff stage board and outstanding tasks.
// A card lands in one of the eleven columns only when its stored stage
// already is that column. Every other value, including a blank Meta stage,
// stays in Unstaged. Nothing here invents a stage the database does not store.

import { TEST_SOURCES, leadSelected, windowDays } from './pipeline.js';

export const STALE_MS = 14 * 86400000;

export const COLUMNS = [
  { id: 'new_lead', title: 'New lead', stores: 'No stored stage uses this name yet' },
  { id: 'hello_sent', title: 'Hello sent', stores: 'No stored stage uses this name yet' },
  { id: 'engagement', title: 'Engagement', stores: 'No stored stage uses this name yet' },
  { id: 'triage', title: 'Triage', stores: 'No stored stage uses this name yet' },
  { id: 'pre_lor', title: 'Pre-LOR', stores: 'Stored value: Pre-LOR' },
  { id: 'lor', title: 'LOR', stores: 'Stored value: LOR' },
  { id: 'placed', title: 'Placed', stores: 'No stored stage uses this name yet' },
  { id: 'terms', title: 'Terms', stores: 'Stored value: terms_received or terms_issued' },
  { id: 'el_signed', title: 'EL signed', stores: 'Stored value: EL Signed' },
  { id: 'legals', title: 'Legals', stores: 'Stored value: legals' },
  { id: 'completed', title: 'Completed', stores: 'Stored value: completed or Completed' },
];

export const UNSTAGED = {
  id: 'unstaged',
  title: 'Unstaged',
  stores: 'Blank, or a stored stage that is not one of the eleven columns',
};

const LEAD_TO_COLUMN = {
  'pre-lor': 'pre_lor',
  lor: 'lor',
  'el signed': 'el_signed',
  completed: 'completed',
};

const CASE_TO_COLUMN = {
  terms_received: 'terms',
  terms_issued: 'terms',
  legals: 'legals',
  completed: 'completed',
};

// One legal stored spelling per column. Terms has two case values, so a drop
// onto Terms is refused rather than picking one of them.
export const LEAD_WRITE = {
  pre_lor: 'Pre-LOR',
  lor: 'LOR',
  el_signed: 'EL Signed',
  completed: 'Completed',
};

export const CASE_WRITE = {
  legals: 'legals',
  completed: 'completed',
};

const WRITERS = new Set(['principal', 'crm_operator']);

export function mayWrite(actor) {
  const role = String(actor?.role || actor?.seat?.role || '').trim().toLowerCase();
  return WRITERS.has(role);
}

export function columnWriters(columnId) {
  const who = [];
  if (LEAD_WRITE[columnId]) who.push('lead');
  if (CASE_WRITE[columnId]) who.push('case');
  return who;
}

function norm(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function columnForStage(source, stage) {
  const key = norm(stage);
  if (!key) return 'unstaged';
  const table = source === 'lead' ? LEAD_TO_COLUMN : CASE_TO_COLUMN;
  return table[key] || 'unstaged';
}

export function stageWrite(card, columnId) {
  if (!card) return { ok: false, error: 'missing' };
  if (card.column === columnId) return { ok: true, patch: null };
  if (columnId === 'unstaged') return { ok: false, error: 'unsupported' };
  const table = card.source === 'lead' ? LEAD_WRITE : CASE_WRITE;
  const stage = table[columnId];
  if (!stage) return { ok: false, error: 'unsupported' };
  if (card.rawStage === stage) return { ok: true, patch: null };
  return { ok: true, patch: { stage } };
}

function textUrgent(...values) {
  return values.some((value) => /\burgent\b/i.test(String(value || '')));
}

function money(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '';
  return '£' + Math.round(number).toLocaleString('en-GB');
}

function flagsOf(value) {
  if (Array.isArray(value)) return value.map((item) => String(item));
  return [];
}

function staleAt(value, now, closed) {
  if (closed) return false;
  const time = new Date(value || 0).getTime();
  if (!Number.isFinite(time) || time <= 0) return false;
  return now - time > STALE_MS;
}

export function cardFromCase(row, now = Date.now()) {
  if (!row || row.is_seed === true) return null;
  const id = String(row.id || '').trim();
  if (!id) return null;
  const rawStage = String(row.stage || '').trim();
  const column = columnForStage('case', rawStage);
  const status = String(row.status || '').trim();
  const flags = flagsOf(row.case_flags);
  const urgent = status === 'live_urgent' || textUrgent(row.next_action_summary, rawStage);
  const priority = String(row.priority || '').trim();
  const flagged = flags.includes('at_risk') || flags.includes('on_hold') || status === 'on_hold';
  const closed = column === 'completed' || status === 'completed';
  return {
    id: `case:${id}`,
    recordId: id,
    source: 'case',
    kind: 'case',
    title: String(row.case_label || row.case_ref || 'Untitled case').replace(/\s+/g, ' ').trim().slice(0, 140),
    ref: String(row.case_ref || '').trim().slice(0, 80),
    rawStage,
    column,
    owner: String(row.owner_label || row.case_owner_label || '').trim().slice(0, 80),
    nextAction: String(row.next_action_summary || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    loan: money(row.gross_facility),
    urgent,
    priority: priority === 'p1',
    flagged,
    stale: staleAt(row.updated_at || row.created_at, now, closed),
    updatedAt: row.updated_at || row.created_at || '',
    href: '',
  };
}

export function cardFromLead(row, now = Date.now(), days) {
  if (!row || !row.id) return null;
  const source = String(row.source || '');
  if (TEST_SOURCES.has(source)) return null;
  const staged = norm(row.stage).length > 0;
  if (!staged && !leadSelected(row, now, days)) return null;
  const rawStage = String(row.stage || '').trim();
  const column = columnForStage('lead', rawStage);
  return {
    id: `lead:${row.id}`,
    recordId: String(row.id),
    source: 'lead',
    kind: 'lead',
    title: String(row.full_name || 'Unnamed lead').replace(/\s+/g, ' ').trim().slice(0, 140),
    ref: source.slice(0, 40),
    rawStage,
    column,
    owner: String(row.assigned_to || '').trim().slice(0, 80),
    nextAction: '',
    loan: String(row.loan_amount_band || '').trim().slice(0, 40),
    urgent: textUrgent(rawStage),
    priority: false,
    flagged: false,
    stale: staleAt(row.updated_at || row.created_at, now, column === 'completed'),
    updatedAt: row.updated_at || row.created_at || '',
    href: '',
  };
}

function compareCards(a, b) {
  if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
  return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
}

export function groupCards(cards) {
  const columns = COLUMNS.map((column) => ({ ...column, cards: [] }));
  const unstaged = { ...UNSTAGED, cards: [] };
  const byId = new Map(columns.map((column) => [column.id, column]));
  for (const card of cards) {
    const column = byId.get(card.column) || unstaged;
    column.cards.push(card);
  }
  for (const column of columns) column.cards.sort(compareCards);
  unstaged.cards.sort(compareCards);
  return { columns, unstaged };
}

function taskUrgent(row) {
  return textUrgent(row.title, row.detail, row.kind) || String(row.kind || '') === 'urgent_fix' || String(row.priority || '') === 'p1';
}

function taskBase(row, source) {
  const due = row.due_at || row.chase_at || '';
  const dueTime = new Date(due || 0).getTime();
  const overdue = Number.isFinite(dueTime) && dueTime > 0 && dueTime < Date.now();
  return {
    id: `${source}:${row.id}`,
    recordId: String(row.id),
    source,
    title: String(row.title || 'Untitled task').replace(/\s+/g, ' ').trim().slice(0, 140),
    detail: String(row.detail || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    status: String(row.status || 'open'),
    owner: String(row.assigned_to || row.owner_label || '').trim().slice(0, 80),
    dueAt: due,
    overdue,
    urgent: taskUrgent(row),
    byron: row.needs_byron_approval === true,
    blocked: String(row.blocked_reason || '').trim().slice(0, 120),
    kind: String(row.kind || row.priority || '').slice(0, 40),
  };
}

export function taskFromPublic(row) {
  if (!row || !row.id) return null;
  if (String(row.status || 'open') === 'done') return null;
  const task = taskBase(row, 'public');
  task.leadId = row.lead_id ? String(row.lead_id) : '';
  task.caseId = '';
  return task;
}

export function taskFromPipeline(row) {
  if (!row || !row.id) return null;
  const status = String(row.status || 'open');
  if (status === 'done' || status === 'cancelled') return null;
  const task = taskBase(row, 'pipeline');
  task.caseId = row.case_id ? String(row.case_id) : '';
  task.leadId = '';
  return task;
}

function compareTasks(a, b) {
  const hot = (task) => task.urgent || task.byron;
  if (hot(a) !== hot(b)) return hot(a) ? -1 : 1;
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  return String(a.dueAt || '9999').localeCompare(String(b.dueAt || '9999'));
}

export function attachTasks(cards, tasks) {
  const byCard = new Map();
  for (const task of tasks) {
    const key = task.caseId ? `case:${task.caseId}` : (task.leadId ? `lead:${task.leadId}` : '');
    if (!key) continue;
    const list = byCard.get(key) || [];
    list.push(task);
    byCard.set(key, list);
  }
  return cards.map((card) => {
    const next = (byCard.get(card.id) || []).slice().sort(compareTasks)[0];
    const withLink = { ...card, href: `/staff/cockpit/board#card-${encodeURIComponent(card.id)}` };
    if (!next || withLink.nextAction) return withLink;
    return { ...withLink, nextAction: next.title, taskDue: next.dueAt };
  });
}

export function linkTasks(tasks) {
  return tasks.map((task) => {
    const cardId = task.caseId ? `case:${task.caseId}` : (task.leadId ? `lead:${task.leadId}` : '');
    return {
      ...task,
      href: cardId ? `/staff/cockpit/board#card-${encodeURIComponent(cardId)}` : '',
    };
  }).sort(compareTasks);
}

export function presentBoard({ cases, leads, publicTasks, pipelineTasks, now = Date.now(), days } = {}) {
  const window = days || windowDays();
  const cards = []
    .concat((cases || []).map((row) => cardFromCase(row, now)).filter(Boolean))
    .concat((leads || []).map((row) => cardFromLead(row, now, window)).filter(Boolean));
  const tasks = linkTasks([]
    .concat((publicTasks || []).map(taskFromPublic).filter(Boolean))
    .concat((pipelineTasks || []).map(taskFromPipeline).filter(Boolean)));
  const linked = attachTasks(cards, tasks);
  const board = groupCards(linked);
  const mark = tasks.length ? tasks.map((task) => `${task.id}:${task.status}:${task.dueAt}`).join('|') : 'none';
  return { ...board, tasks, mark, now };
}

export function londonMorning(dateStr, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const utc = new Date(`${dateStr}T09:00:00Z`);
  if (Number.isNaN(utc.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/London',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(utc).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  const instant = new Date(utc.getTime() - (asUtc - utc.getTime()));
  if (instant.getTime() < now.getTime() - 60000) return '';
  return instant.toISOString();
}

export function tomorrowDate(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now).map((part) => [part.type, part.value]));
  const today = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  today.setUTCDate(today.getUTCDate() + 1);
  return today.toISOString().slice(0, 10);
}

export function taskPatch(task, action, { due, now, actor } = {}) {
  if (!task) return { ok: false, error: 'missing' };
  const stamp = now || new Date().toISOString();
  if (action === 'done') {
    const patch = { status: 'done', completed_at: stamp };
    if (task.source === 'public') patch.completed_by = String(actor || 'staff').slice(0, 80);
    return { ok: true, patch };
  }
  if (action === 'reopen') {
    const patch = { status: 'open', completed_at: null };
    if (task.source === 'public') patch.completed_by = null;
    return { ok: true, patch };
  }
  if (action === 'snooze') {
    if (!due) return { ok: false, error: 'date' };
    const patch = { due_at: due };
    if (task.source === 'pipeline') patch.chase_at = due;
    return { ok: true, patch };
  }
  return { ok: false, error: 'unsupported' };
}

export function fixtureRows(now = Date.now()) {
  const day = 86400000;
  const iso = (offset) => new Date(now + offset).toISOString();
  return {
    cases: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        case_ref: 'FIX-LEG',
        case_label: 'Fixture legals file',
        stage: 'legals',
        status: 'live_urgent',
        priority: 'p1',
        owner_label: 'Byron',
        next_action_summary: 'Chase the solicitor',
        updated_at: iso(-day),
        case_flags: [],
        gross_facility: 250000,
        is_seed: false,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        case_ref: 'FIX-TERMS',
        case_label: 'Fixture terms file',
        stage: 'terms_received',
        status: 'active',
        priority: 'p3',
        owner_label: 'Jess',
        next_action_summary: 'Read the terms',
        updated_at: iso(-20 * day),
        case_flags: ['at_risk'],
        gross_facility: 400000,
        is_seed: false,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        case_ref: 'FIX-PACK',
        case_label: 'Fixture packaging file',
        stage: 'packaging',
        status: 'active',
        priority: 'p2',
        owner_label: 'Cai',
        next_action_summary: 'Pack is still open',
        updated_at: iso(-2 * day),
        case_flags: [],
        gross_facility: null,
        is_seed: false,
      },
    ],
    leads: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        full_name: 'Fixture LOR lead',
        status: 'contacted',
        source: 'manual',
        stage: 'LOR',
        loan_amount_band: '250-500k',
        assigned_to: 'Byron',
        created_at: iso(-day),
        updated_at: iso(-day),
        fb_created_time: null,
        tier: 'standard',
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        full_name: 'Fixture blank-stage lead',
        status: 'new',
        source: 'meta_secured_review',
        stage: null,
        loan_amount_band: '',
        assigned_to: '',
        created_at: iso(-2 * day),
        updated_at: iso(-2 * day),
        fb_created_time: iso(-2 * day),
        tier: 'standard',
      },
    ],
    publicTasks: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        lead_id: '55555555-5555-4555-8555-555555555555',
        kind: 'urgent_fix',
        title: 'Call the blank-stage lead',
        detail: 'First hello has not gone out',
        due_at: iso(-3600000),
        status: 'open',
        assigned_to: 'Byron',
        completed_at: null,
        completed_by: null,
      },
    ],
    pipelineTasks: [
      {
        id: '77777777-7777-4777-8777-777777777777',
        case_id: '11111111-1111-4111-8111-111111111111',
        title: 'Solicitor update',
        detail: 'Waiting on the draft',
        owner_label: 'Byron',
        status: 'open',
        priority: 'p3',
        due_at: iso(day),
        chase_at: null,
        needs_byron_approval: true,
        blocked_reason: null,
        completed_at: null,
      },
    ],
  };
}
