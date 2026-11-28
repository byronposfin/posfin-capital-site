// Runs after a fact-find address save. Failures stay on the enrichment row.
// The public fact-find response is never given this result.
import { propertyDataKey } from './propertydata-env.js';
import {
  addressKey,
  bedroomsFrom,
  callPropertyDataAvm,
  collectComparables,
  composeAvm,
  floorAreaFlag,
  indicativeFromComps,
  lookupSubjectEpc,
  m2ToSqft,
  portalLinks,
  streetName,
  subjectFloorArea,
  valuationSaleParams,
} from './property-comps.js';
import {
  BORROWER_TITLE,
  NAME_FLAG,
  buildLorModel,
  diffSnapshots,
  lorSnapshot,
  lorStoragePath,
  renderLorPdf,
  sha256,
} from './lor-report.js';

const BUCKET = 'lor-reports';
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_MS = 2 * 60 * 1000;

function serviceConfig(env = process.env) {
  const url = String(env.FF_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.FF_ALERT_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

function headers(key, { json = true, profile = true, prefer } = {}) {
  const out = { apikey: key, Authorization: `Bearer ${key}` };
  if (json) out['Content-Type'] = 'application/json';
  if (profile) {
    out['Accept-Profile'] = 'pipeline';
    out['Content-Profile'] = 'pipeline';
  }
  if (prefer) out.Prefer = prefer;
  return out;
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function epcKey(env) {
  return String(env.EPC_API_KEY || env.EPC_API_TOKEN || '').trim();
}

export function buildSubject(lead, extras = {}) {
  const answers = { ...(lead?.answers || {}) };
  for (const [key, value] of Object.entries(extras || {})) {
    if (answers[key] == null || answers[key] === '') answers[key] = value;
  }
  const address = String(answers.security_address || lead?.security_address || '').trim();
  const postcode = String(answers.security_postcode || lead?.security_postcode || '').trim();
  const floor = subjectFloorArea(answers);
  return {
    address,
    postcode,
    address_key: addressKey(postcode, address),
    asset_type: answers.asset_type || null,
    property_type: answers.property_type || answers.asset_type || null,
    residential_type: answers.residential_type || null,
    bedrooms: bedroomsFrom(answers.bedrooms),
    bathrooms: bedroomsFrom(answers.bathrooms),
    reception_rooms: bedroomsFrom(answers.reception_rooms),
    garden: answers.garden || null,
    parking: answers.parking || null,
    square_footage: answers.square_footage ?? null,
    floor_area_unit_entered: answers.floor_area_unit_entered || null,
    ...floor,
    epc_registration_date: floor.epc_registration_date || answers.epc_registration_date || null,
    epc_certificate_number: answers.epc_certificate_number || null,
    construction_age_band: null,
    built_form: null,
  };
}

function matchHash(subject) {
  return sha256({
    address: subject.address_key,
    bedrooms: subject.bedrooms,
    bathrooms: subject.bathrooms,
    sqft: subject.floor_area_sqft,
    source: subject.floor_area_source,
    type: subject.residential_type || subject.asset_type,
    epc: subject.epc_certificate_number,
  });
}

async function loadLead(cfg, { resumeHash, leadId, fetcher }) {
  const filter = leadId ? `id=eq.${leadId}` : `resume_hash=eq.${resumeHash}`;
  const response = await fetcher(`${cfg.url}/rest/v1/web_leads?${filter}&select=id,reference,resume_hash,status,form_stage,form_step,is_test,answers,security_address,security_postcode,loan_amount,property_value`, {
    headers: headers(cfg.key),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const rows = await readJson(response);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function findEnrichment(cfg, leadId, addressKeyValue, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/property_enrichment?lead_id=eq.${leadId}&address_key=eq.${encodeURIComponent(addressKeyValue)}&select=*`, {
    headers: headers(cfg.key),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const rows = await readJson(response);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function patchEnrichment(cfg, leadId, addressKeyValue, fields, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/property_enrichment?lead_id=eq.${leadId}&address_key=eq.${encodeURIComponent(addressKeyValue)}`, {
    method: 'PATCH',
    headers: headers(cfg.key, { prefer: 'return=minimal' }),
    body: JSON.stringify(fields),
    signal: AbortSignal.timeout(8000),
  });
  return response.ok;
}

async function saveEnrichment(cfg, row, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/property_enrichment?on_conflict=lead_id,address_key`, {
    method: 'POST',
    headers: headers(cfg.key, { prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify(row),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const detail = await readJson(response);
    const error = new Error('enrichment_save_failed');
    error.detail = detail?.message || detail?.code || response.status;
    throw error;
  }
  const rows = await readJson(response);
  return Array.isArray(rows) ? rows[0] : rows;
}

async function listVersions(cfg, leadId, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/lor_versions?lead_id=eq.${leadId}&select=id,version_no,input_hash,snapshot,storage_path,created_at,status,case_key&order=version_no.desc`, {
    headers: headers(cfg.key),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const rows = await readJson(response);
  return Array.isArray(rows) ? rows : [];
}

async function uploadPdf(cfg, path, pdf, fetcher) {
  const response = await fetcher(`${cfg.url}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: {
      ...headers(cfg.key, { json: false, profile: false }),
      'Content-Type': 'application/pdf',
      'x-upsert': 'false',
    },
    body: pdf,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok && response.status !== 409) {
    const error = new Error('lor_upload_failed');
    error.detail = response.status;
    throw error;
  }
}

async function insertVersion(cfg, row, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/lor_versions`, {
    method: 'POST',
    headers: headers(cfg.key, { prefer: 'return=representation' }),
    body: JSON.stringify(row),
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 409) return { conflict: true };
  if (!response.ok) {
    const error = new Error('lor_insert_failed');
    error.detail = response.status;
    throw error;
  }
  const rows = await readJson(response);
  return { row: Array.isArray(rows) ? rows[0] : rows };
}

function modelFor(args) {
  let model = buildLorModel(args);
  if (model.compliance.ok) return model;
  model = buildLorModel({ ...args, snapshot: { ...args.snapshot, exit_plan: null } });
  if (!model.compliance.ok) {
    const error = new Error('lor_compliance');
    error.failures = model.compliance.failures;
    throw error;
  }
  return model;
}

async function ensurePreLor(cfg, lead, fetcher) {
  const response = await fetcher(`${cfg.url}/rest/v1/rpc/lor_insert_draft`, {
    method: 'POST',
    headers: headers(cfg.key),
    body: JSON.stringify({
      p_case_key: `web:${lead.id}`,
      p_source_table: 'pipeline.web_leads',
      p_source_id: lead.id,
      p_lead_id: lead.id,
      p_reference: lead.reference || null,
      p_address: lead.security_address || null,
      p_postcode: lead.security_postcode || null,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('pre_lor_failed');
}

async function publishLor(cfg, lead, enrichment, subject, fetcher, now) {
  const freshLead = await loadLead(cfg, { leadId: lead.id, fetcher }) || lead;
  const answers = { ...(freshLead.answers || {}) };
  for (const [key, value] of Object.entries(lead.answers || {})) {
    if (answers[key] == null || answers[key] === '') answers[key] = value;
  }
  await ensurePreLor(cfg, freshLead, fetcher);
  const snapshot = lorSnapshot({
    lead: { ...freshLead, answers },
    subject,
    avm: enrichment.avm,
    comps: enrichment.comps || [],
    portals: enrichment.sources?.portals,
  });
  const inputHash = sha256(snapshot);
  const versions = await listVersions(cfg, freshLead.id, fetcher);
  const latest = versions[0] || null;
  if (latest && (latest.status === 'approved' || latest.status === 'released')) {
    return { version_no: latest.version_no, created: false, id: latest.id };
  }
  const same = versions.find((version) => version.input_hash === inputHash && ['built', 'approved', 'released'].includes(version.status));
  if (same) return { version_no: same.version_no, created: false, id: same.id };
  const previous = versions[0] || null;
  const versionNo = previous ? Number(previous.version_no) + 1 : 1;
  const first = await storeVersion(cfg, freshLead, enrichment, snapshot, versionNo, previous?.snapshot || null, inputHash, fetcher, now);
  if (!first.conflict) return first.saved;
  const again = await listVersions(cfg, freshLead.id, fetcher);
  const found = again.find((version) => version.input_hash === inputHash && ['built', 'approved', 'released'].includes(version.status));
  if (found) return { version_no: found.version_no, created: false, id: found.id };
  const nextNo = again.reduce((max, version) => Math.max(max, Number(version.version_no) || 0), versionNo) + 1;
  const retried = await storeVersion(cfg, freshLead, enrichment, snapshot, nextNo, again[0]?.snapshot || null, inputHash, fetcher, now);
  if (retried.conflict) throw new Error('lor_version_conflict');
  return retried.saved;
}

async function storeVersion(cfg, lead, enrichment, snapshot, versionNo, previousSnapshot, inputHash, fetcher, now) {
  const diff = diffSnapshots(previousSnapshot, snapshot);
  const createdAt = new Date(now).toISOString();
  const model = modelFor({ snapshot, versionNo, diff, reference: lead.reference, createdAt });
  const pdf = renderLorPdf(model);
  const storagePath = lorStoragePath(lead.id, versionNo, inputHash);
  await uploadPdf(cfg, storagePath, pdf, fetcher);
  const saved = await insertVersion(cfg, versionRow(lead, enrichment, versionNo, inputHash, snapshot, diff, storagePath, sha256(pdf)), fetcher);
  if (saved.conflict) return { conflict: true };
  return { conflict: false, saved: { version_no: versionNo, created: true, id: saved.row?.id || null, diff } };
}

function versionRow(lead, enrichment, versionNo, inputHash, snapshot, diff, storagePath, fileHash) {
  return {
    lead_id: lead.id,
    enrichment_id: enrichment.id,
    reference: lead.reference,
    version_no: versionNo,
    input_hash: inputHash,
    title: BORROWER_TITLE,
    snapshot,
    diff_summary: diff,
    flags: [NAME_FLAG],
    storage_bucket: BUCKET,
    storage_path: storagePath,
    pdf_sha256: fileHash,
    case_key: `web:${lead.id}`,
    source_table: 'pipeline.web_leads',
    source_id: lead.id,
    status: 'built',
  };
}

async function applySubjectEpc(subject, env, fetcher) {
  const looked = await lookupSubjectEpc({ subject, apiKey: epcKey(env), fetcher, cache: new Map() });
  if (!looked?.epc) return { subject, epc_status: looked?.status || (epcKey(env) ? 'no_match' : 'not_configured') };
  const sqft = m2ToSqft(looked.epc.floorAreaM2);
  const next = { ...subject };
  if (!next.floor_area_sqft && sqft) {
    next.floor_area_sqft = sqft;
    next.floor_area_source = 'epc';
    next.floor_area_flag = floorAreaFlag(looked.epc.registrationDate);
    next.epc_registration_date = looked.epc.registrationDate || null;
  }
  next.epc_certificate_number = next.epc_certificate_number || looked.epc.certificateNumber || null;
  if (next.bedrooms == null && looked.epc.bedrooms != null) next.bedrooms = looked.epc.bedrooms;
  return { subject: next, epc_status: 'matched' };
}

export async function runPropertyEnrichmentJob({ resumeHash, leadId, extras, claimed = false, env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  const cfg = serviceConfig(env);
  if (!cfg.url || !cfg.key || /^http:\/\/127\.0\.0\.1/.test(cfg.url)) return { ok: false, skipped: 'not_configured' };
  const lead = await loadLead(cfg, { resumeHash, leadId, fetcher });
  if (!lead) return { ok: false, error: 'lead_not_found' };
  let subject = buildSubject(lead, extras);
  if (!subject.address_key) return { ok: true, skipped: 'address_incomplete' };
  const existing = await findEnrichment(cfg, lead.id, subject.address_key, fetcher);
  const locked = !claimed && existing?.status === 'running' && now - new Date(existing.updated_at).getTime() < LOCK_MS;
  if (locked) {
    await patchEnrichment(cfg, lead.id, subject.address_key, { refresh_at: new Date(now).toISOString() }, fetcher);
    return { ok: true, skipped: 'in_progress', queued: true };
  }
  let hash = matchHash(subject);
  const reusable = (row, currentHash) => Boolean(
    row && row.avm && row.match_hash === currentHash && now - new Date(row.updated_at).getTime() < FRESH_MS && row.status !== 'running',
  );
  let fresh = reusable(existing, hash);
  let epcApplied = { subject, epc_status: subject.floor_area_source === 'epc' ? 'saved' : (epcKey(env) ? 'not_required' : 'not_configured') };
  if (!fresh) {
    epcApplied = await applySubjectEpc(subject, env, fetcher);
    subject = epcApplied.subject;
    hash = matchHash(subject);
    fresh = reusable(existing, hash);
  }
  let enrichment = existing;
  if (fresh && existing.status !== 'complete') {
    enrichment = await saveEnrichment(cfg, {
      lead_id: lead.id,
      reference: lead.reference,
      address_key: subject.address_key,
      match_hash: hash,
      subject,
      status: 'complete',
      updated_at: new Date(now).toISOString(),
    }, fetcher) || existing;
  }
  if (!fresh) {
    const running = await saveEnrichment(cfg, {
      lead_id: lead.id,
      reference: lead.reference,
      address_key: subject.address_key,
      match_hash: matchHash(subject),
      subject,
      status: 'running',
      error: null,
      updated_at: new Date(now).toISOString(),
    }, fetcher);
    try {
      const provider = await callPropertyDataAvm({
        apiKey: propertyDataKey('PROPERTYDATA_API_KEY', env),
        subject,
        fetcher,
      });
      const collected = await collectComparables({ subject, fetcher, epcKey: epcKey(env), now });
      const indicative = indicativeFromComps(collected.comps, subject.floor_area_sqft);
      const avm = composeAvm(provider, indicative);
      const street = streetName(subject.address);
      const portals = portalLinks({ postcode: subject.postcode, street, town: '' });
      const flags = [];
      if (subject.floor_area_flag) flags.push({ id: 'epc_floor_area', text: subject.floor_area_flag });
      if (!epcKey(env)) flags.push({ id: 'epc_not_configured', text: 'EPC_API_KEY is not set, so comparables could not be joined to floor area.' });
      if (avm.gap) flags.push({ id: 'avm_gap', text: avm.gap });
      flags.push({ id: 'portals', text: portals.note });
      if ((valuationSaleParams(subject).missing || []).length) {
        flags.push({ id: 'avm_inputs', missing: valuationSaleParams(subject).missing });
      }
      enrichment = await saveEnrichment(cfg, {
        lead_id: lead.id,
        reference: lead.reference,
        address_key: subject.address_key,
        match_hash: matchHash(subject),
        subject,
        avm,
        comps: collected.comps,
        sources: { ...collected.sources, portals, epc_subject: epcApplied.epc_status, avm_status: avm.status },
        flags,
        status: 'complete',
        error: null,
        updated_at: new Date(now).toISOString(),
      }, fetcher);
      enrichment = enrichment || running;
    } catch (error) {
      const message = String(error?.message || 'enrichment_failed').slice(0, 180);
      enrichment = await saveEnrichment(cfg, {
        lead_id: lead.id,
        reference: lead.reference,
        address_key: subject.address_key,
        match_hash: hash,
        subject,
        status: 'failed',
        error: message,
        avm: { kind: 'indicative', label: 'indicative, not an AVM', status: 'error', estimate: null, gap: 'The enrichment job failed before a figure could be saved.' },
        comps: [],
        sources: { portals: portalLinks({ postcode: subject.postcode, street: streetName(subject.address) }) },
        flags: [{ id: 'job_failed', text: message }],
        updated_at: new Date(now).toISOString(),
      }, fetcher);
    }
  }
  if (fresh && existing?.subject) {
    subject = {
      ...existing.subject,
      ...subject,
      floor_area_sqft: subject.floor_area_sqft || existing.subject.floor_area_sqft,
      floor_area_source: subject.floor_area_source || existing.subject.floor_area_source,
      floor_area_flag: subject.floor_area_flag || existing.subject.floor_area_flag,
    };
  }
  let lor = null;
  let lorFailed = false;
  try {
    lor = await publishLor(cfg, { ...lead, answers: { ...(lead.answers || {}), ...(extras || {}) } }, enrichment, subject, fetcher, now);
  } catch (error) {
    console.error('lor_publish_failed', String(error?.message || error).slice(0, 120));
    lor = { created: false, error: 'lor_publish_failed' };
    lorFailed = true;
    await patchEnrichment(cfg, lead.id, subject.address_key, { status: 'pending', error: 'lor_publish_failed' }, fetcher);
  }
  if (!lorFailed) {
    const latest = await findEnrichment(cfg, lead.id, subject.address_key, fetcher);
    const refreshAt = latest?.refresh_at ? new Date(latest.refresh_at).getTime() : 0;
    if (refreshAt >= now) {
      await patchEnrichment(cfg, lead.id, subject.address_key, { status: 'pending', refresh_at: null }, fetcher);
    }
  }
  return {
    ok: enrichment?.status !== 'failed' && !lorFailed,
    lead_id: lead.id,
    enrichment_id: enrichment?.id || null,
    status: enrichment?.status || null,
    lor,
  };
}

export async function drainPropertyEnrichment({ env = process.env, fetcher = fetch, now = Date.now(), limit = 2 } = {}) {
  const cfg = serviceConfig(env);
  if (!cfg.url || !cfg.key) return { ok: false, skipped: 'not_configured' };
  const response = await fetcher(`${cfg.url}/rest/v1/rpc/claim_property_enrichment`, {
    method: 'POST',
    headers: headers(cfg.key),
    body: JSON.stringify({ p_limit: limit }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return { ok: false, error: 'drain_failed' };
  const rows = await readJson(response);
  const results = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    results.push(await runPropertyEnrichmentJob({ leadId: row.lead_id, claimed: true, env, fetcher, now }));
  }
  return { ok: true, ran: results.length, results };
}

async function versionsForCase(cfg, caseKey, fetcher) {
  const key = String(caseKey || '');
  if (!/^[\w:-]+$/.test(key)) return [];
  const response = await fetcher(`${cfg.url}/rest/v1/lor_versions?case_key=eq."${key}"&select=id,version_no,storage_bucket,storage_path,status,case_key&order=version_no.desc`, {
    headers: headers(cfg.key),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const rows = await readJson(response);
  return Array.isArray(rows) ? rows : [];
}

async function signReport(cfg, row, fetcher) {
  if (!row?.storage_path) return { ok: false, error: 'version' };
  const signed = await fetcher(`${cfg.url}/storage/v1/object/sign/${row.storage_bucket || BUCKET}/${row.storage_path}`, {
    method: 'POST',
    headers: headers(cfg.key, { profile: false }),
    body: JSON.stringify({ expiresIn: 900 }),
    signal: AbortSignal.timeout(8000),
  });
  if (!signed.ok) return { ok: false, error: 'sign_failed', released: row.status === 'released' };
  const body = await readJson(signed);
  const path = body?.signedURL || body?.signedUrl || '';
  if (!path) return { ok: false, error: 'sign_failed', released: row.status === 'released' };
  const url = path.startsWith('http') ? path : `${cfg.url}/storage/v1${path}`;
  return { ok: true, expires_in: 900, url, version_no: row.version_no };
}

export async function releaseLorVersion({ versionId, callWith, callScheduledAt, releasedBy, env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  if (!['Byron', 'Chris', 'Lizzie'].includes(callWith)) return { ok: false, error: 'call_with' };
  const cfg = serviceConfig(env);
  if (!cfg.url || !cfg.key) return { ok: false, error: 'not_configured' };
  const id = String(versionId || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: 'version' };
  let when = null;
  if (callScheduledAt) {
    const parsed = new Date(callScheduledAt);
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: 'call_scheduled_at' };
    when = parsed.toISOString();
  }
  const response = await fetcher(`${cfg.url}/rest/v1/lor_versions?id=eq.${id}&select=id,lead_id,case_key,version_no,storage_bucket,storage_path,status`, {
    headers: headers(cfg.key),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return { ok: false, error: 'release_failed' };
  const rows = await readJson(response);
  const row = Array.isArray(rows) ? rows[0] : null;
  const caseKey = row?.case_key || (row?.lead_id ? `web:${row.lead_id}` : '');
  if (!caseKey) return { ok: false, error: 'version' };
  const versions = await versionsForCase(cfg, caseKey, fetcher);
  const latest = versions[0] || null;
  if (!latest?.storage_path) return { ok: false, error: 'version' };
  if (latest.status === 'released') return signReport(cfg, latest, fetcher);
  if (latest.status !== 'approved' || latest.id !== row.id) return { ok: false, error: 'version' };
  const appended = await fetcher(`${cfg.url}/rest/v1/rpc/append_lor_status`, {
    method: 'POST',
    headers: headers(cfg.key),
    body: JSON.stringify({
      p_case_key: caseKey,
      p_status: 'released',
      p_released_by: String(releasedBy || '').slice(0, 80),
      p_call_with: callWith,
      p_call_at: when,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!appended.ok) {
    const again = await versionsForCase(cfg, caseKey, fetcher);
    if (again[0]?.status === 'released') return signReport(cfg, again[0], fetcher);
    return { ok: false, error: 'release_failed' };
  }
  return signReport(cfg, { ...latest, status: 'released' }, fetcher);
}

