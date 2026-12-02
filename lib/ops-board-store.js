// Reads and writes the live staff board. The service role is used only after
// the cockpit has already accepted a staff session. A preview without that key
// can still read through the signed-in staff token.

import { staffSupabaseUrl } from './staff-auth.js';
import { windowDays } from './pipeline.js';
import { presentBoard } from './ops-board.js';

const MAIN = 'https://vgflcrfaudrvrdmxjdtl.supabase.co';
const KEYS = ['PIPELINE_SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'FF_ALERT_SERVICE_KEY', 'FF_SUPABASE_KEY'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function boardConfig(env = process.env) {
  const raw = String(env.SUPABASE_URL || env.PIPELINE_SUPABASE_URL || env.FF_SUPABASE_URL || '').replace(/\/+$/, '');
  const url = raw || MAIN;
  const key = KEYS.map((name) => String(env[name] || '').trim()).find(Boolean) || '';
  if (url !== MAIN) return { url, key: '', blocked: 'not_main_project' };
  if (!key) return { url, key: '', blocked: 'missing_key' };
  return { url, key, blocked: '' };
}

function headers(key, token, profile, extra = {}) {
  const result = {
    apikey: key,
    Authorization: `Bearer ${token || key}`,
    Accept: 'application/json',
    ...extra,
  };
  if (profile) {
    result['Accept-Profile'] = profile;
    result['Content-Profile'] = profile;
  }
  return result;
}

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

async function getRows(fetchImpl, url, key, token, profile) {
  const response = await fetchImpl(url, { headers: headers(key, token, profile) });
  if (!response.ok) return { rows: [], status: response.status };
  const body = await readJson(response);
  return { rows: Array.isArray(body) ? body : [], status: response.status };
}

function leadQuery(url, now, days) {
  const since = encodeURIComponent(new Date(now - days * 86400000).toISOString());
  const or = [
    `fb_created_time.gte.${since}`,
    `and(fb_created_time.is.null,created_at.gte.${since})`,
    'status.neq.new',
    'stage.not.is.null',
  ].join(',');
  const select = 'id,full_name,status,source,stage,loan_amount_band,assigned_to,created_at,updated_at,fb_created_time,tier';
  return `${url}/rest/v1/leads?select=${select}&or=(${or})&limit=2000`;
}

function caseQuery(url) {
  const select = 'id,case_ref,case_label,stage,status,priority,owner_label,case_owner_label,next_action_summary,updated_at,created_at,case_flags,gross_facility,is_seed';
  return `${url}/rest/v1/case_register?select=${select}&limit=500`;
}

function publicTaskQuery(url) {
  const select = 'id,lead_id,kind,title,detail,due_at,status,assigned_to,completed_at,completed_by';
  return `${url}/rest/v1/tasks?select=${select}&or=(status.is.null,status.neq.done)&order=due_at.asc&limit=200`;
}

function pipelineTaskQuery(url) {
  const select = 'id,case_id,title,detail,owner_label,status,priority,due_at,chase_at,needs_byron_approval,blocked_reason,completed_at';
  return `${url}/rest/v1/tasks?select=${select}&status=not.in.(done,cancelled)&order=due_at.asc&limit=200`;
}

export async function loadLive(env, fetchImpl = fetch, access = '') {
  const cfg = boardConfig(env);
  const anon = String(env.STAFF_SUPABASE_ANON_KEY || '').trim();
  const userUrl = staffSupabaseUrl({ ...env, STAFF_AUTH_MODE: 'supabase' });
  const useUser = !cfg.key && anon && access && userUrl === MAIN;
  if (cfg.blocked && !useUser) {
    return { blocked: cfg.blocked, board: presentBoard({}) };
  }
  const url = useUser ? userUrl : cfg.url;
  const key = useUser ? anon : cfg.key;
  const token = useUser ? access : cfg.key;
  const now = Date.now();
  const days = windowDays(env);
  const [leads, cases, publicTasks, pipelineTasks] = await Promise.all([
    getRows(fetchImpl, leadQuery(url, now, days), key, token, ''),
    getRows(fetchImpl, caseQuery(url), key, token, 'pipeline'),
    getRows(fetchImpl, publicTaskQuery(url), key, token, ''),
    getRows(fetchImpl, pipelineTaskQuery(url), key, token, 'pipeline'),
  ]);
  const reads = [
    ['leads', leads],
    ['cases', cases],
    ['public tasks', publicTasks],
    ['pipeline tasks', pipelineTasks],
  ];
  const failed = reads.filter(([, item]) => item.status >= 400);
  const board = presentBoard({
    cases: cases.status >= 400 ? [] : cases.rows,
    leads: leads.status >= 400 ? [] : leads.rows,
    publicTasks: publicTasks.status >= 400 ? [] : publicTasks.rows,
    pipelineTasks: pipelineTasks.status >= 400 ? [] : pipelineTasks.rows,
    now,
    days,
  });
  if (!failed.length) return { blocked: '', partial: false, board };
  const detail = failed.map(([name, item]) => `${name} read failed (${item.status})`).join('; ');
  if (failed.length === reads.length) return { blocked: detail, partial: false, board: presentBoard({}) };
  return { blocked: detail, partial: true, board };
}

function tableOf(source) {
  if (source === 'public') return { name: 'tasks', profile: '' };
  if (source === 'pipeline') return { name: 'tasks', profile: 'pipeline' };
  if (source === 'case') return { name: 'case_register', profile: 'pipeline' };
  if (source === 'lead') return { name: 'leads', profile: '' };
  return null;
}

export async function writeRow(env, fetchImpl, access, source, id, patch) {
  if (!UUID.test(String(id || '')) || !patch || !Object.keys(patch).length) return { ok: false, error: 'missing' };
  const table = tableOf(source);
  if (!table) return { ok: false, error: 'missing' };
  const cfg = boardConfig(env);
  const anon = String(env.STAFF_SUPABASE_ANON_KEY || '').trim();
  const userUrl = staffSupabaseUrl({ ...env, STAFF_AUTH_MODE: 'supabase' });
  const attempts = [];
  if (access && anon && userUrl === MAIN && source !== 'public') {
    attempts.push({ url: userUrl, key: anon, token: access });
  }
  if (cfg.key) attempts.push({ url: cfg.url, key: cfg.key, token: cfg.key });
  if (access && anon && userUrl === MAIN && source === 'public') {
    attempts.push({ url: userUrl, key: anon, token: access });
  }
  if (!attempts.length) return { ok: false, error: 'missing_key' };
  let last = { ok: false, error: 'not_written' };
  for (const attempt of attempts) {
    const response = await fetchImpl(`${attempt.url}/rest/v1/${table.name}?id=eq.${id}`, {
      method: 'PATCH',
      headers: headers(attempt.key, attempt.token, table.profile, {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      }),
      body: JSON.stringify(patch),
    });
    const body = await readJson(response);
    const row = Array.isArray(body) ? body[0] : null;
    if (response.ok && row) return { ok: true, row };
    last = { ok: false, error: response.ok ? 'not_written' : `write_failed_${response.status}` };
  }
  return last;
}
