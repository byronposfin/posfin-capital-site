import { readCookie, readFields, redirect, sendHtml, sendJson, setPrivate, writeStaffCookie } from '../lib/case-http.js';
import { establishSession, sessionAllows } from '../lib/cockpit-store.js';
import { caseIsByronOnly, resolveCommandActor } from '../lib/command-dashboard.js';
import { applyDeskMoves, filterOwner, groupColumns, loadCrmBoard, summariseLeads, windowDays } from '../lib/pipeline.js';
import { canonicalStage, composeLiveBoard, factFindView, stageKnown } from '../lib/pipeline-board.js';
import { renderConfirm, renderFactFind, renderPipeline, renderPipelineLogin } from '../lib/pipeline-html.js';
import { caseRefOf, fetchFactFindRecord, fetchLeadLinks, fetchPlacements, fetchRegisterCases, fetchStageHistory, leadUuid, saveBoardMove } from '../lib/pipeline-store.js';
import { BROKA, confirmCopy, feeDraft, lenderChoices, nextLor, queueExternal, scrub } from '../lib/pipeline-actions.js';
import { audienceOf, loadRaceBundle, normaliseCaseRef, renderRaceCardDocument, tabOf } from '../lib/race-card.js';

const MAIN = 'https://vgflcrfaudrvrdmxjdtl.supabase.co';
// Dedicated pipeline key, then the service role. The anon key is last: under RLS it reads 0 lead rows.
const KEY_ORDER = ['PIPELINE_SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'FF_SUPABASE_KEY'];

function firstSet(env, names) {
  for (const name of names) {
    const value = String(env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export function pipelineConfig(env = process.env) {
  return {
    url: String(env.PIPELINE_SUPABASE_URL || env.FF_SUPABASE_URL || '').replace(/\/+$/, ''),
    key: firstSet(env, KEY_ORDER),
    days: windowDays(env),
  };
}

export function pipelineMode(req, fields = {}) {
  const url = new URL(req.url || '/', 'https://posfin.local');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const queryDemo = String(url.searchParams.get('demo') || (req.query && req.query.demo) || '').trim();
  const posted = String((fields && fields.demo) || '').trim();
  const demo = path === '/staff/cockpit/pipeline/demo'
    || path.endsWith('/pipeline/demo')
    || queryDemo === '1'
    || queryDemo === 'true'
    || posted === '1'
    || posted === 'true';
  const owner = String(url.searchParams.get('owner') || (req.query && req.query.owner) || 'all').trim() || 'all';
  return { demo, owner };
}

export async function fetchLeads(cfg, fetcher = fetch, now = Date.now()) {
  if (!cfg.url || !cfg.key || cfg.url !== MAIN) return { rows: [], blocked: cfg.url && cfg.url !== MAIN ? 'not_main_project' : 'missing_key' };
  const since = new Date(now - cfg.days * 86400000).toISOString();
  const query = [
    'select=id,full_name,email,phone,status,source,loan_amount_band,assigned_to,created_at,fb_created_time',
    `or=(and(fb_created_time.gte.${encodeURIComponent(since)}),and(fb_created_time.is.null,created_at.gte.${encodeURIComponent(since)}),status.neq.new)`,
    'limit=2000',
  ].join('&');
  const res = await fetcher(`${cfg.url}/rest/v1/leads?${query}`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
  });
  if (!res.ok) return { rows: [], blocked: `read_failed_${res.status}` };
  const rows = await res.json();
  return { rows: Array.isArray(rows) ? rows : [], blocked: '' };
}

export function boardFrom(leads, now, days, owner = 'all', options = {}) {
  const demo = !!(options && options.demo);
  const state = globalThis.__posfinPipelineActions || { moves: [] };
  if (demo) {
    const cases = applyDeskMoves(loadCrmBoard(), state.moves);
    const board = stamp(groupColumns(filterOwner(cases, owner)));
    board.intake = emptyIntake();
    board.demo = true;
    return board;
  }
  const rows = Array.isArray(leads) ? leads : [];
  const live = composeLiveBoard({
    leads: rows,
    cases: options.cases || [],
    placements: options.placements || [],
    history: options.history || [],
    links: options.links || [],
    now,
    days,
  });
  const board = stamp(groupColumns(filterOwner(live, owner)));
  board.intake = summariseLeads(rows, now, days, new Set());
  board.registerCases = Array.isArray(options.cases) ? options.cases.length : 0;
  board.schemaReady = options.schemaReady !== false;
  board.demo = false;
  return board;
}

function emptyIntake() {
  return {
    fetched: 0,
    skipped: { test_source: 0, archived_new: 0, outside_window_still_new: 0 },
    selectedRows: 0,
    dedupedByContact: 0,
    nameClash: 0,
    cardsAdded: 0,
  };
}

function deskRef(card) {
  const ref = String(card && card.caseRef || '').trim();
  if (ref) return ref;
  return String(card && card.id || '').trim();
}

function withDeskRef(card) {
  const ref = deskRef(card);
  if (!ref || ref === card.caseRef) return card;
  return { ...card, caseRef: ref };
}

function deskLabel(card) {
  return String(card.caseRef || '').trim() || card.name || card.id || '';
}

function stamp(board) {
  const state = globalThis.__posfinPipelineActions || { lors: [], els: [], queue: [] };
  const cards = board.columns.flatMap((column) => column.cards).concat(board.parked, board.completed);
  for (const card of cards) {
    const ref = deskRef(card);
    if (!ref) continue;
    const versions = state.lors.filter((item) => item.caseRef === ref).map((item) => item.version);
    if (versions.length) card.history.push({ source: 'desk', stage: card.stage, note: `LOR versions kept: ${versions.join(', ')}` });
    const waiting = state.queue.filter((item) => item.caseRef === ref && item.status === 'awaiting Byron approval');
    for (const item of waiting) card.history.push({ source: 'desk', stage: card.stage, note: `${item.kind} awaiting Byron approval` });
  }
  return board;
}

function bag() {
  if (!globalThis.__posfinPipelineActions) globalThis.__posfinPipelineActions = { lors: [], els: [], queue: [], moves: [] };
  return globalThis.__posfinPipelineActions;
}

async function readBoard(env, owner, demo, fetcher = fetch) {
  const now = Date.now();
  if (demo) {
    return {
      board: boardFrom([], now, windowDays(env), owner, { demo: true }),
      loaded: { rows: [], blocked: '' },
      cfg: pipelineConfig(env),
    };
  }
  const cfg = pipelineConfig(env);
  const loaded = await fetchLeads(cfg, fetcher, now);
  let cases = [];
  let placements = [];
  let history = [];
  let links = [];
  let schemaReady = true;
  if (!loaded.blocked) {
    const [caseRes, placeRes, historyRes, linkRes] = await Promise.all([
      fetchRegisterCases(cfg, fetcher),
      fetchPlacements(cfg, fetcher),
      fetchStageHistory(cfg, fetcher),
      fetchLeadLinks(cfg, fetcher),
    ]);
    cases = caseRes.rows || [];
    placements = (placeRes.rows || []).filter((row) => row && row.card_key);
    history = (historyRes.rows || []).filter((row) => row && row.card_key);
    links = (linkRes.rows || []).filter((row) => row && row.lead_id && row.case_ref);
    schemaReady = placeRes.schemaReady !== false;
  }
  return {
    board: boardFrom(loaded.rows, now, cfg.days, owner, { demo: false, cases, placements, history, links, schemaReady }),
    loaded,
    cfg,
    schemaReady,
  };
}

function boardCounts(board, loaded, demo) {
  const lanes = board.columns.map((column) => [column.title, column.cards]).concat([['Parked / Declined', board.parked], ['Completed', board.completed]]);
  const columns = lanes.map(([title, cards]) => ({
    title,
    total: cards.length,
    supabase: cards.filter((card) => card.source === 'supabase-leads' || card.source === 'case-register').length,
    fixture: cards.filter((card) => card.source !== 'supabase-leads' && card.source !== 'case-register').length,
  }));
  const supabaseCards = columns.reduce((sum, column) => sum + column.supabase, 0);
  const fixtureCards = columns.reduce((sum, column) => sum + column.fixture, 0);
  return {
    mode: demo ? 'demo' : 'live',
    supabaseCards,
    fixtureCards,
    columns,
    leads: demo ? emptyIntake() : (board.intake || null),
    blocked: demo ? '' : (loaded.blocked || ''),
    registerCases: demo ? 0 : (board.registerCases || 0),
    schemaReady: demo ? true : board.schemaReady !== false,
  };
}

function pageBanner(loaded, counts, days, demo) {
  if (demo) return `Demo mode. ${counts.fixtureCards} synthetic placeholder cards. Live client rows are not loaded.`;
  if (loaded.blocked) return `Live Supabase leads were not read (${loaded.blocked}). Synthetic placeholder cards are not shown. Nothing was written.`;
  const fetched = counts.leads && counts.leads.fetched != null ? counts.leads.fetched : 0;
  const register = counts.registerCases ? ` ${counts.registerCases} register rows read.` : '';
  const pending = counts.schemaReady === false ? ' Board history tables are not on the database yet, so a move cannot be saved until the migration is applied.' : '';
  return `${counts.supabaseCards} live Supabase cards from ${fetched} rows read.${register} Last ${days} days, plus older leads that are not still new. No rows were updated or deleted.${pending}`;
}

function viewOptions(board, loaded, cfg, owner, demo, banner) {
  return { owner, demo, banner, counts: boardCounts(board, loaded, demo), days: cfg.days };
}

function flatCards(board) {
  return board.columns.flatMap((column) => column.cards).concat(board.parked, board.completed);
}

async function handleAction(fields, res, env, owner, demo) {
  const current = await readBoard(env, owner, demo);
  const flat = flatCards(current.board);
  const card = flat.find((item) => item.caseRef === fields.case || item.id === fields.case);
  if (fields.action === 'move' || fields.action === 'route-chris') {
    if (!card) return sendHtml(res, 404, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, 'That card is not on this board. Nothing was written.')));
    const now = new Date().toISOString();
    const movedBy = ['Byron', 'Chris', 'Aadi', 'Lizzy'].includes(fields.moved_by) ? fields.moved_by : 'Byron';
    const to = canonicalStage(fields.action === 'route-chris' ? card.stage : fields.to);
    if (!stageKnown(to)) return sendHtml(res, 400, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, 'That stage is not on the board. Nothing was written.')));
    const who = card.caseRef || card.name;
    const label = fields.action === 'route-chris' ? `${who} is now on Chris.` : `${who} moved from ${card.stage} to ${to}.`;
    if (demo) {
      bag().moves.push({
        caseRef: card.caseRef || card.id,
        from: card.stage,
        to,
        owner: fields.action === 'route-chris' ? 'Chris' : undefined,
        movedBy,
        at: now,
        note: fields.action === 'route-chris' ? 'Routed to Chris' : (to === 'parked' ? 'Parked from the desk' : 'Stage move on the demo board'),
      });
      const next = await readBoard(env, owner, demo);
      return sendHtml(res, 200, renderPipeline(next.board, viewOptions(next.board, next.loaded, next.cfg, owner, demo, `${label} Demo board only. No live client row was read or changed.`)));
    }
    const saved = await saveBoardMove(current.cfg, globalThis.fetch, {
      cardKey: card.id,
      leadId: leadUuid(card),
      caseRef: caseRefOf(card) || null,
      to,
      actor: movedBy,
      owner: fields.action === 'route-chris' ? 'Chris' : card.owner || null,
      note: fields.action === 'route-chris' ? 'Routed to Chris' : 'Moved on the deal flow board',
    });
    const next = await readBoard(env, owner, demo);
    const banner = saved.ok
      ? `${label} Saved. Who, when, from and to are on the stage history.`
      : (saved.reason === 'schema_pending'
        ? 'That move was not saved. The board tables are not on the database yet. The card stayed where it was.'
        : 'That move was not saved. The card stayed where it was.');
    return sendHtml(res, saved.ok ? 200 : 503, renderPipeline(next.board, viewOptions(next.board, next.loaded, next.cfg, owner, demo, banner)));
  }
  if (!card) return sendHtml(res, 404, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, 'That card is not on this board. Nothing was sent.')));
  const now = new Date().toISOString();
  const actor = 'Byron';
  const subject = withDeskRef(card);
  const who = deskLabel(card);
  const lenders = lenderChoices([].concat(fields.lenders || []));
  if (fields.action === 'lor') {
    const made = nextLor(bag().lors, subject, actor, now);
    bag().lors.push(made.doc);
    card.history.push({ source: 'desk', stage: card.stage, note: `LOR v${made.doc.version} drafted. Prior versions kept: ${made.kept}. Not sent.` });
    return sendHtml(res, 200, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, `LOR v${made.doc.version} saved for ${who}. It has not been sent. PLACED was not called.`)));
  }
  if (fields.action === 'el') {
    const fees = feeDraft(card.loan, fields.proc, fields.broker);
    bag().els.push({ caseRef: subject.caseRef, at: now, ...fees, status: 'draft' });
    const amounts = fees.loan == null ? 'Loan not confirmed, so the fee amounts are blank.' : `Proc ${fees.procPct}% and broker ${fees.brokerPct}%.`;
    return sendHtml(res, 200, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, `EL draft saved for ${who}. ${amounts} Not sent for signature.`)));
  }
  const external = fields.action === 'title' || fields.action === 'send-lor';
  if (external && fields.confirm !== 'yes') {
    const preview = queueExternal({
      kind: fields.action,
      caseRef: subject.caseRef,
      lenders,
      chosen: [].concat(fields.lenders || [BROKA]),
      cost: fields.action === 'title' ? 'HMLR official copies are a paid order. The price is not confirmed here.' : 'No send fee is charged from this page.',
      actor,
      now,
    });
    return sendHtml(res, 200, renderConfirm(scrub(confirmCopy(preview)), { ...fields, demo: demo ? '1' : '', lenders: preview.recipients }));
  }
  const queued = queueExternal({
    kind: fields.action,
    caseRef: subject.caseRef,
    lenders,
    chosen: [].concat(fields.lenders || [BROKA]),
    cost: fields.action === 'title' ? 'HMLR official copies are a paid order. The price is not confirmed here.' : 'No send fee is charged from this page.',
    actor,
    now,
  });
  bag().queue.push(queued);
  card.history.push({ source: 'desk', stage: card.stage, note: `${queued.kind} queued as ${queued.status}. PLACED not called.` });
  return sendHtml(res, 200, renderPipeline(current.board, viewOptions(current.board, current.loaded, current.cfg, owner, demo, `${who} is awaiting Byron approval. Recipients: ${queued.recipients.join(', ')}. Nothing was sent or charged.`)));
}

async function serveFactFind(res, env, demo, query) {
  const loaded = await readBoard(env, 'all', demo);
  const card = flatCards(loaded.board).find((item) => item.id === query.factfind || item.caseRef === query.factfind);
  const record = !demo && query.factfind ? await fetchFactFindRecord(loaded.cfg, globalThis.fetch, query.factfind) : null;
  if (!card && !record) return sendHtml(res, 404, renderFactFind(factFindView({ case_ref: query.factfind || '' }), { demo }));
  const view = factFindView({
    full_name: card && card.name,
    email: card && card.email,
    phone: card && card.phone,
    case_ref: card && card.caseRef,
    isTest: !!(card && card.isTest) || !!(record && record.is_test),
    ...(record || {}),
  });
  return sendHtml(res, 200, renderFactFind(view, { demo }));
}

function queryOf(req) {
  let fromUrl = {};
  try {
    fromUrl = Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams);
  } catch {
    fromUrl = {};
  }
  return { ...fromUrl, ...(req.query || {}) };
}

async function serveRace(req, res, env, deps, query) {
  const caseRef = normaliseCaseRef(query.race);
  const audience = audienceOf(query.audience);
  const tab = tabOf(query.tab);
  const format = String(query.format || '').trim().toLowerCase();
  if (!caseRef) {
    const message = 'A valid case reference is required.';
    return format === 'json'
      ? sendJson(res, 400, { error: message })
      : sendHtml(res, 400, renderRaceCardDocument({ ok: false, error: message, audience, tab }, { surface: 'pipeline' }));
  }
  const actor = await resolveCommandActor(req, { env, fetch: deps.fetch });
  if (!actor.ok || actor.seat !== 'byron') {
    try {
      if (await caseIsByronOnly(env, deps.fetch, caseRef)) {
        const message = 'That case is limited to Byron.';
        return format === 'json'
          ? sendJson(res, 403, { error: message })
          : sendHtml(res, 403, renderRaceCardDocument({ ok: false, error: message, case_ref: caseRef, audience, tab }, { surface: 'pipeline' }));
      }
    } catch (error) {
      if (error?.code !== 'schema_pending') {
        const status = error?.code === 'not_configured' ? 503 : 502;
        const message = error?.publicMessage || 'The current race card could not be read.';
        return format === 'json'
          ? sendJson(res, status, { error: message })
          : sendHtml(res, status, renderRaceCardDocument({ ok: false, error: message, case_ref: caseRef, audience, tab }, { surface: 'pipeline' }));
      }
    }
  }
  try {
    const model = await loadRaceBundle(env, deps.fetch || fetch, caseRef, { audience, tab });
    if (format === 'json') return sendJson(res, 200, model);
    return sendHtml(res, 200, renderRaceCardDocument(model, { surface: 'pipeline' }));
  } catch (error) {
    const status = error?.code === 'not_configured' || error?.code === 'schema_pending' ? 503 : 502;
    const message = error?.publicMessage || 'The current race card could not be read.';
    if (format === 'json') return sendJson(res, status, { error: message });
    return sendHtml(res, status, renderRaceCardDocument({ ok: false, error: message, case_ref: caseRef, audience, tab }, { surface: 'pipeline' }));
  }
}

export default async function handler(req, res, deps = {}) {
  setPrivate(res);
  const env = deps.env || process.env;
  try {
    if (req.method === 'POST') {
      const fields = await readFields(req);
      const { demo } = pipelineMode(req, fields);
      if (fields.password && !fields.action) {
        const login = await establishSession({ email: fields.email, password: fields.password }, { env });
        if (!login.ok) return sendHtml(res, 401, renderPipelineLogin({ demo }));
        writeStaffCookie(res, req, login.session);
        return redirect(res, demo ? '/staff/cockpit/pipeline/demo' : '/staff/cockpit/pipeline');
      }
      if (fields.action === 'lor' || fields.action === 'el' || fields.action === 'title' || fields.action === 'send-lor' || fields.action === 'move' || fields.action === 'route-chris') {
        const session = readCookie(req, 'pf_staff');
        if (!session || !await sessionAllows(session, { env })) return sendHtml(res, 401, renderPipelineLogin({ demo }));
        return await handleAction(fields, res, env, 'all', demo);
      }
    }
    const { demo, owner } = pipelineMode(req);
    const session = readCookie(req, 'pf_staff');
    if (!session || !await sessionAllows(session, { env })) return sendHtml(res, 401, renderPipelineLogin({ demo }));
    const query = queryOf(req);
    if (query.race) return serveRace(req, res, env, deps, query);
    if (query.factfind || query.card) {
      query.factfind = query.factfind || query.card;
      return serveFactFind(res, env, demo, query);
    }
    const loaded = await readBoard(env, owner, demo);
    const banner = pageBanner(loaded.loaded, boardCounts(loaded.board, loaded.loaded, demo), loaded.cfg.days, demo);
    return sendHtml(res, 200, renderPipeline(loaded.board, viewOptions(loaded.board, loaded.loaded, loaded.cfg, owner, demo, banner)));
  } catch (error) {
    console.error('[pipeline]', error.code || 'pipeline_failed');
    let demo = false;
    try { demo = pipelineMode(req).demo; } catch { demo = false; }
    const board = boardFrom([], Date.now(), 60, 'all', { demo });
    const banner = demo
      ? 'The demo board could not be read. Nothing was written.'
      : 'Live Supabase leads could not be read. Synthetic placeholder cards are not shown. Nothing was written.';
    return sendHtml(res, 503, renderPipeline(board, { owner: 'all', demo, banner }));
  }
}
