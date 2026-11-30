// Lender intel for the staff cockpit.
// A signed-in staff access token calls pipeline.staff_lender_intel().
// The service role is never used. Preview without that token shows sample rows.

import { staffSupabaseUrl } from './staff-auth.js';

export const CATEGORIES = [
  { id: 'asset', label: 'Asset type' },
  { id: 'listed', label: 'Listed' },
  { id: 'charge', label: 'Charge position' },
  { id: 'ltv', label: 'LTV / size' },
  { id: 'geography', label: 'Geography' },
  { id: 'credit', label: 'Credit / insolvency' },
  { id: 'development', label: 'Development' },
  { id: 'regulated', label: 'Regulated' },
];

const CATEGORY_IDS = new Set(CATEGORIES.map((item) => item.id));
const MONEY = /(?:£|gbp)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|bn|million|billion))?/gi;
const PERCENT = /\b\d+(?:\.\d+)?\s?%/g;
const BLOCKED = [/\bCIFAS\b/gi, /\bGlenhawk\b/gi, /\bKPC\b/gi];

export function scrubNames(value) {
  let text = String(value ?? '');
  for (const pattern of BLOCKED) {
    pattern.lastIndex = 0;
    text = text.replace(pattern, '[withheld]');
  }
  return text;
}

function hideFigures(value) {
  MONEY.lastIndex = 0;
  PERCENT.lastIndex = 0;
  return value.replace(MONEY, '[withheld]').replace(PERCENT, '[withheld]');
}

export function scrubFigures(text, category = '') {
  const value = String(text ?? '');
  const feeCategory = /\b(fees?|pricing|interest)\b/i.test(String(category || ''));
  if (feeCategory) return hideFigures(value);
  return value.split(/(\n+|(?<=[.!?])\s+)/).map((part) => {
    if (!/\bfees?\b/i.test(part)) return part;
    return hideFigures(part);
  }).join('');
}

export function presentText(text, category = '') {
  return scrubFigures(scrubNames(text), category).replace(/\s+\n/g, '\n').trim();
}

export function normName(value) {
  return presentText(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(ltd|limited|plc|llp|inc|uk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function lenderSlug(name) {
  return normName(name).replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'lender';
}

export function categoryBuckets(category) {
  const value = String(category || '').toLowerCase();
  const hits = [];
  if (/asset|land|occupan|tenancy|product type|use \/ policy|security/.test(value)) hits.push('asset');
  if (/listed/.test(value)) hits.push('listed');
  if (/charge/.test(value)) hits.push('charge');
  if (/ltv|loan size|loan \/ asset|appetite and size|leverage|\bsize\b/.test(value)) hits.push('ltv');
  if (/geograph|panel/.test(value)) hits.push('geography');
  if (/credit|adverse|insolven|receivership|administration|distress|possession/.test(value)) hits.push('credit');
  if (/development|planning|part-complete|works|refurb/.test(value)) hits.push('development');
  if (/regulat/.test(value)) hits.push('regulated');
  return hits;
}

export function mentionsGradeI(text) {
  const value = String(text || '');
  if (/\bgrade\s*(?:i|1|one)\b(?!i)/i.test(value)) return true;
  if (/\bgi\s+listed\b/i.test(value)) return true;
  return /\bg1\s+listed\b/i.test(value);
}

export function mentionsGradeII(text) {
  const value = String(text || '');
  return /\bgrade\s*(?:ii|2|two)\b/i.test(value) || /\bG2\s+listed\b/i.test(value);
}

export function acceptsGradeII(text) {
  const value = String(text || '');
  if (!mentionsGradeII(value)) return false;
  const parts = value.split(/(?<=[.!?])\s+|\n+/);
  return parts.some((sentence) => {
    if (!mentionsGradeII(sentence)) return false;
    const refusal = /\b(no|not|outside of policy|do not|don't|unable|will not|won't|cannot|can't|decline|declined)\b/i.test(sentence);
    const acceptance = /\b(ok|okay|only|accept|consider|depend(?:ent|ing)?|generally|can lend|we can)\b/i.test(sentence);
    if (refusal && !acceptance) return false;
    return acceptance;
  });
}

export function isListedStatus(category) {
  return String(category || '').trim().toLowerCase() === 'listed status';
}

function rowText(row) {
  return [row.lender_statement, row.what_it_tells_us, row.rule_derived, row.change_made].join('\n');
}

export function isGradeIRow(row) {
  return isListedStatus(row.category) || mentionsGradeI(rowText(row));
}

export function isGradeIIRow(row) {
  return acceptsGradeII(rowText(row));
}

export function safeWeb(url) {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return '';
  if (/[\s<>"']/.test(value)) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function matchDirectory(lender, directory) {
  const wanted = normName(lender);
  if (!wanted || wanted === 'withheld') return null;
  const rows = (directory || []).filter((item) => item && item.id && normName(item.name));
  const exact = rows.filter((item) => normName(item.name) === wanted);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const fuzzy = rows.filter((item) => {
    const name = normName(item.name);
    const shorter = Math.min(name.length, wanted.length);
    if (shorter < 8) return false;
    return name.startsWith(`${wanted} `) || wanted.startsWith(`${name} `);
  });
  return fuzzy.length === 1 ? fuzzy[0] : null;
}

function stamp(iso, days) {
  return new Date(Date.parse(iso) - days * 86400000).toISOString();
}

export function sampleDirectory() {
  return [
    {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Harbour Gate Capital',
      website: 'https://example.invalid/harbour-gate',
      lender_type: 'Bridge',
      broka_listing: 'Listed',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'North Pier Lending',
      website: 'https://example.invalid/north-pier',
      lender_type: 'Specialist',
      broka_listing: 'Listed with conditions',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Field and Co',
      website: 'https://example.invalid/field',
      lender_type: 'Bridge',
      broka_listing: 'Trading assets',
    },
  ];
}

export function sampleRows(nowIso = '2026-11-30T12:00:00.000Z') {
  const row = (patch) => ({
    id: patch.id,
    response_date: patch.response_date,
    case_name: patch.case_name,
    lender: patch.lender,
    contact: patch.contact,
    stage: patch.stage || 'Recorded',
    category: patch.category,
    lender_statement: patch.lender_statement,
    what_it_tells_us: patch.what_it_tells_us || '',
    change_made: patch.change_made || '',
    status: patch.status || 'Recorded',
    rule_derived: patch.rule_derived || '',
    created_at: stamp(nowIso, patch.days),
  });
  return [
    row({
      id: 'LR-SAMPLE-001',
      days: 1,
      response_date: '2026-11-29 09:15 CET',
      case_name: 'TEST-CASTLE',
      lender: 'Harbour Gate Capital',
      contact: 'ada.north@example.invalid',
      category: 'Listed status',
      lender_statement: 'We do not lend on Grade I listed buildings.',
      what_it_tells_us: 'No Grade I listed.',
      rule_derived: 'No Grade I listed.',
    }),
    row({
      id: 'LR-SAMPLE-002',
      days: 2,
      response_date: '2026-11-28 11:05 CET',
      case_name: 'TEST-CASTLE',
      lender: 'North Pier Lending',
      contact: 'ben.pier@example.invalid',
      category: 'Listed status',
      lender_statement: 'As we can only lend on Grade II listed, not Grade I.',
      what_it_tells_us: 'Grade II listed only; no Grade I.',
      rule_derived: 'Grade II listed only; no Grade I.',
    }),
    row({
      id: 'LR-SAMPLE-003',
      days: 3,
      response_date: '2026-11-27 16:40 CET',
      case_name: 'TEST-YARD',
      lender: 'West Arch Capital',
      contact: 'case.desk@example.invalid',
      category: 'Listed status / works',
      lender_statement: "We don't have an appetite to fund Grade 1 listed buildings. Generally Grade 2 listed buildings are ok dependent upon use.",
      what_it_tells_us: 'No Grade I listed. Grade II generally ok depending on use.',
      rule_derived: 'No Grade I listed. Grade II generally ok depending on use.',
    }),
    row({
      id: 'LR-SAMPLE-004',
      days: 4,
      response_date: '2026-11-26 12:41 CET',
      case_name: 'TEST-CASTLE',
      lender: 'Marsh and Grey',
      contact: 'desk@example.invalid',
      category: 'Listed status',
      lender_statement: 'Grade I and Grade II listed properties being offered as security are outside of policy.',
      what_it_tells_us: 'No Grade I or Grade II listed.',
      rule_derived: 'No Grade I or Grade II listed.',
    }),
    row({
      id: 'LR-SAMPLE-005',
      days: 5,
      response_date: '2026-11-25 10:00 CET',
      case_name: 'TEST-YARD',
      lender: 'Field & Co',
      contact: 'assets@example.invalid',
      category: 'Asset type',
      lender_statement: 'Holiday parks and piers are outside appetite.',
      what_it_tells_us: 'No piers.',
      rule_derived: 'No piers.',
    }),
    row({
      id: 'LR-SAMPLE-006',
      days: 6,
      response_date: '2026-11-24 15:20 CET',
      case_name: 'TEST-YARD',
      lender: 'Second Desk Lending',
      contact: 'charges@example.invalid',
      category: 'Charge position',
      lender_statement: 'Second charge bridging is not available.',
      rule_derived: 'No second charge bridging.',
    }),
    row({
      id: 'LR-SAMPLE-007',
      days: 6,
      response_date: '2026-11-24 15:22 CET',
      case_name: 'TEST-CASTLE',
      lender: 'Level Lending',
      contact: 'size@example.invalid',
      category: 'LTV',
      lender_statement: 'Maximum 65% LTV on a trading asset.',
      rule_derived: '65% LTV cap on trading assets.',
    }),
    row({
      id: 'LR-SAMPLE-008',
      days: 8,
      response_date: '2026-11-20 09:00 CET',
      case_name: 'TEST-YARD',
      lender: 'County Bridge',
      contact: 'map@example.invalid',
      category: 'Geography',
      lender_statement: 'We do not lend in Northern Ireland.',
      rule_derived: 'No Northern Ireland.',
    }),
    row({
      id: 'LR-SAMPLE-009',
      days: 9,
      response_date: '2026-11-18 13:10 CET',
      case_name: 'TEST-CASTLE',
      lender: 'Works Capital',
      contact: 'works@example.invalid',
      category: 'Loan size (development)',
      lender_statement: 'Development loans under the published minimum are declined.',
      rule_derived: 'Development minimum applies.',
    }),
    row({
      id: 'LR-SAMPLE-010',
      days: 2,
      response_date: '2026-11-28 08:30 CET',
      case_name: 'TEST-YARD',
      lender: 'Home Bridge',
      contact: 'regulated@example.invalid',
      category: 'Regulation',
      lender_statement: 'Regulated residential bridge is outside this desk.',
      rule_derived: 'No regulated residential bridge.',
    }),
    row({
      id: 'LR-SAMPLE-011',
      days: 3,
      response_date: '2026-11-27 09:45 CET',
      case_name: 'TEST-CASTLE',
      lender: 'Clear Ledger',
      contact: 'credit@example.invalid',
      category: 'Insolvency',
      lender_statement: 'An insolvency concluded this year is too recent.',
      rule_derived: 'Recent insolvency is too recent.',
    }),
    row({
      id: 'FB-SAMPLE-001',
      days: 40,
      response_date: '2026-10-01 11:00 CET',
      case_name: 'TEST-YARD',
      lender: 'Case Note Lender',
      contact: 'notes@example.invalid',
      category: 'General',
      stage: 'Case feedback',
      lender_statement: 'The sponsor must evidence the exit before terms.',
      what_it_tells_us: 'Exit evidence comes before terms.',
      change_made: 'Exit evidence is now asked up front.',
      rule_derived: 'Evidence the exit before terms.',
    }),
  ];
}

function mapResponse(row) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.id || '').trim().slice(0, 80);
  if (!id) return null;
  return {
    id,
    response_date: String(row.response_date || '').trim().slice(0, 80),
    case_name: String(row.case_name || '').trim().slice(0, 160),
    lender: String(row.lender || '').trim().slice(0, 160) || 'Unknown lender',
    contact: String(row.contact || '').trim().slice(0, 160),
    stage: String(row.stage || '').trim().slice(0, 80),
    category: String(row.category || '').trim().slice(0, 120),
    lender_statement: String(row.lender_statement || ''),
    what_it_tells_us: String(row.what_it_tells_us || ''),
    change_made: String(row.change_made || ''),
    status: String(row.status || '').trim().slice(0, 80),
    rule_derived: String(row.rule_derived || ''),
    created_at: String(row.created_at || '').trim(),
  };
}

function mapDirectory(row) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.id || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return null;
  const name = presentText(row.name).slice(0, 160);
  if (!name) return null;
  return {
    id,
    name,
    website: safeWeb(row.website),
    lender_type: presentText(row.lender_type).slice(0, 80),
    broka_listing: presentText(row.broka_listing).slice(0, 240),
  };
}

function quoteOf(row) {
  return {
    id: row.id,
    date: presentText(row.response_date),
    contact: presentText(row.contact),
    caseName: presentText(row.case_name),
    category: presentText(row.category),
    stage: presentText(row.stage),
    status: presentText(row.status),
    statement: presentText(row.lender_statement, row.category),
    tells: presentText(row.what_it_tells_us, row.category),
    change: presentText(row.change_made, row.category),
    rule: presentText(row.rule_derived, row.category),
    createdAt: row.created_at,
    buckets: categoryBuckets(row.category),
  };
}

function groupRows(rows, directory) {
  const groups = new Map();
  for (const row of rows) {
    const lender = presentText(row.lender) || 'Unknown lender';
    const key = normName(lender) || lender.toLowerCase();
    if (!groups.has(key)) {
      const match = matchDirectory(lender, directory);
      groups.set(key, {
        lender,
        href: match ? `/staff/cockpit/lender-intel/placed/${match.id}` : '',
        placedId: match ? match.id : '',
        quotes: [],
      });
    }
    groups.get(key).quotes.push(quoteOf(row));
  }
  return [...groups.values()]
    .map((group) => {
      group.quotes.sort((a, b) => responseTime(b) - responseTime(a));
      const categories = [...new Set(group.quotes.map((item) => item.category).filter(Boolean))];
      return {
        ...group,
        slug: lenderSlug(group.lender),
        count: group.quotes.length,
        categories,
        latest: group.quotes[0] ? group.quotes[0].date : '',
      };
    })
    .sort((a, b) => a.lender.localeCompare(b.lender, 'en-GB'));
}

export function responseTime(row) {
  const created = Date.parse(row.createdAt || row.created_at || '');
  const text = String(row.date || row.response_date || '');
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (match) {
    const parsed = Date.parse(`${match[1]}T${match[2]}:00+01:00`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Number.isFinite(created) ? created : 0;
}

function createdMs(row) {
  const parsed = Date.parse(row.created_at || '');
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function freshRows(rows, lastSeen, nowIso) {
  const now = Date.parse(nowIso);
  const clock = Number.isFinite(now) ? now : Date.now();
  const week = clock - 7 * 86400000;
  const seen = Date.parse(lastSeen || '');
  const hasSeen = Number.isFinite(seen);
  return rows
    .map((row) => {
      const at = createdMs(row);
      if (!Number.isFinite(at)) return null;
      const sinceVisit = hasSeen && at > seen;
      const inWeek = at >= week && at <= clock + 60000;
      if (!sinceVisit && !inWeek) return null;
      return { row, at, reason: sinceVisit ? 'visit' : 'week' };
    })
    .filter(Boolean)
    .sort((a, b) => b.at - a.at);
}

export function filtersFrom(query = {}) {
  const category = CATEGORY_IDS.has(query.category) ? query.category : '';
  const caseName = presentText(query.case || query.case_name || '').slice(0, 160);
  const q = presentText(query.q || '').slice(0, 80);
  return { category, case: caseName, q };
}

function matches(row, filters) {
  if (filters.category && !categoryBuckets(row.category).includes(filters.category)) return false;
  if (filters.case && presentText(row.case_name) !== filters.case) return false;
  if (!filters.q) return true;
  const haystack = [
    row.lender, row.contact, row.case_name, row.category, row.stage, row.status,
    row.lender_statement, row.what_it_tells_us, row.change_made, row.rule_derived,
  ].map((item) => presentText(item, row.category)).join('\n').toLowerCase();
  return haystack.includes(filters.q.toLowerCase());
}

function formatWhen(iso) {
  const parsed = Date.parse(iso || '');
  if (!Number.isFinite(parsed)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsed));
}

export function buildIntelView(loaded, query = {}, clock = {}) {
  const now = clock.now || new Date().toISOString();
  const filters = filtersFrom(query);
  const directory = (loaded.directory || []).map(mapDirectory).filter(Boolean);
  const rows = (loaded.rows || []).map(mapResponse).filter(Boolean);
  const gradeI = groupRows(rows.filter(isGradeIRow), directory);
  const gradeII = groupRows(rows.filter(isGradeIIRow), directory);
  const filtered = rows.filter((row) => matches(row, filters));
  const groups = groupRows(filtered, directory);
  const seen = freshRows(rows, clock.lastSeen, now);
  const directoryByName = new Map();
  for (const group of groupRows(rows, directory)) directoryByName.set(normName(group.lender), group);
  const fresh = seen.map((item) => {
      const lender = presentText(item.row.lender) || 'Unknown lender';
    const known = directoryByName.get(normName(lender));
    const quote = quoteOf(item.row);
    return {
      id: item.row.id,
      lender,
      href: known ? known.href : '',
      slug: lenderSlug(lender),
      date: quote.date,
      category: quote.category,
      statement: quote.statement,
      reason: item.reason,
      added: formatWhen(item.row.created_at),
    };
  });
  const cases = [...new Set(rows.map((row) => presentText(row.case_name)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-GB'));
  const state = loaded.source === 'pending' ? 'pending' : loaded.source === 'fixtures' ? 'sample' : 'live';
  return {
    state,
    warning: loaded.warning || '',
    filters,
    cases,
    gradeI,
    gradeII,
    fresh,
    groups,
    lastSeenLabel: formatWhen(clock.lastSeen),
    counts: {
      lenders: new Set(rows.map((row) => normName(presentText(row.lender)))).size,
      rows: rows.length,
      shownLenders: groups.length,
      shownRows: filtered.length,
    },
  };
}

export function placedEntry(loaded, id) {
  const wanted = String(id || '').trim().toLowerCase();
  const directory = (loaded.directory || []).map(mapDirectory).filter(Boolean);
  const entry = directory.find((item) => item.id === wanted) || null;
  if (!entry) return null;
  const rows = (loaded.rows || []).map(mapResponse).filter(Boolean);
  const related = rows.filter((row) => {
    const match = matchDirectory(presentText(row.lender), [entry]);
    return match && match.id === entry.id;
  });
  return { entry, count: related.length, state: loaded.source === 'fixtures' ? 'sample' : 'live', warning: loaded.warning || '' };
}

async function readJson(response) {
  const text = typeof response.text === 'function' ? await response.text() : '';
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function anonKey(env) {
  return String(env.STAFF_SUPABASE_ANON_KEY || '').trim();
}

async function postIntel(url, key, token, profile, fetcher) {
  const headers = {
    apikey: key,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (profile) {
    headers['Accept-Profile'] = profile;
    headers['Content-Profile'] = profile;
  }
  return fetcher(`${url}/rest/v1/rpc/staff_lender_intel`, {
    method: 'POST',
    headers,
    body: '{}',
    cache: 'no-store',
  });
}

export async function loadLenderIntel(env = process.env, fetchImpl = fetch, accessToken = '', now = new Date().toISOString()) {
  const token = String(accessToken || '').trim();
  if (!token) {
    if (env.VERCEL_ENV === 'production' || String(env.STAFF_AUTH_MODE || '').trim().toLowerCase() === 'supabase') {
      return {
        ok: false,
        source: 'unavailable',
        rows: [],
        directory: [],
        warning: 'A signed-in staff session is required. Sample rows were not substituted.',
      };
    }
    return {
      ok: true,
      source: 'fixtures',
      rows: sampleRows(now),
      directory: sampleDirectory(),
      warning: 'Preview sample. These are not live lender quotes.',
    };
  }
  const url = staffSupabaseUrl({ ...env, STAFF_AUTH_MODE: env.STAFF_AUTH_MODE || 'supabase' });
  const key = anonKey(env);
  if (!url || !key) {
    return {
      ok: false,
      source: 'unavailable',
      rows: [],
      directory: [],
      warning: 'A signed-in staff session is required. Sample rows were not substituted.',
    };
  }
  const fetcher = fetchImpl || fetch;
  let response = await postIntel(url, key, token, 'pipeline', fetcher);
  let body = await readJson(response);
  const missing = response.status === 404 || String(body && (body.code || body.message) || '').includes('PGRST');
  if (missing) {
    response = await postIntel(url, key, token, '', fetcher);
    body = await readJson(response);
  }
  if (response.status === 404 || (body && body.code === 'PGRST202')) {
    return {
      ok: false,
      source: 'pending',
      rows: [],
      directory: [],
      warning: 'The lender intel read is not on the database yet. Byron has not applied supabase/proposed/20261130_staff_lender_intel.sql. Nothing was read with a service key. Sample rows were not substituted.',
    };
  }
  if (response.status === 401 || response.status === 403 || (body && body.code === '42501')) {
    return {
      ok: false,
      source: 'unavailable',
      rows: [],
      directory: [],
      warning: 'This staff sign-in cannot read lender intel. Sample rows were not substituted.',
    };
  }
  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      source: 'unavailable',
      rows: [],
      directory: [],
      warning: 'The lender intel book could not be read. Sample rows were not substituted.',
    };
  }
  const rows = Array.isArray(body.responses) ? body.responses : [];
  const directory = Array.isArray(body.directory) ? body.directory : [];
  return { ok: true, source: 'live', rows, directory, warning: '' };
}
