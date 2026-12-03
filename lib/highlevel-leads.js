// Upserts a website lead into HighLevel and keeps the applicant response independent
// of that call. Credentials stay in the environment. Personal values are not logged.
import { waitUntil } from '@vercel/functions';

export const LOCATION_HEADER = '2021-07-28';
export const API_ROOT = 'https://services.leadconnectorhq.com';
export const PIPELINE_ID = 'zepTfH2xZQQOprkZyWet';
export const STAGE_FORM_SUBMITTED = 'd6736793-6900-4b97-b58a-e1b2a22856d2';
export const STAGE_NEW_ENQUIRY = '1ff8b564-57ff-4b2c-8db0-a07441fca42a';
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._-]{3,119}$/;
const TEST_WORD = /(^|[^A-Za-z])TEST([^A-Za-z]|$)/i;
const SOURCES = ['web-factfind', 'web-lead', 'web-acquisition'];

let leadReferenceReadyFor = '';

export function resetHighlevelCache() {
  leadReferenceReadyFor = '';
}

export function highlevelConfig(env = process.env) {
  const token = String(env.HIGHLEVEL_PRIVATE_TOKEN || '').trim();
  const locationId = String(env.HIGHLEVEL_LOCATION_ID || '').trim();
  const url = String(env.FF_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.FF_ALERT_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    token,
    locationId,
    configured: token.length >= 12 && /^[A-Za-z0-9]+$/.test(locationId) && locationId.length >= 8,
    outbox: /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && key.length >= 20,
    url,
    key,
    pipelineId: String(env.HIGHLEVEL_PIPELINE_ID || PIPELINE_ID).trim() || PIPELINE_ID,
    stageForm: String(env.HIGHLEVEL_STAGE_FORM_SUBMITTED || STAGE_FORM_SUBMITTED).trim() || STAGE_FORM_SUBMITTED,
    stageEnquiry: String(env.HIGHLEVEL_STAGE_NEW_ENQUIRY || STAGE_NEW_ENQUIRY).trim() || STAGE_NEW_ENQUIRY,
  };
}

function localBackend(env) {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(env.FF_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/+$/, ''));
}

export function toE164(value) {
  let digits = String(value || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = `44${digits.slice(1)}`;
  if (digits.startsWith('44') && digits.length >= 11 && digits.length <= 13) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0')) return `+${digits}`;
  return '';
}

export function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : '';
}

export function moneyNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value < 1000 || value > 1e12) return null;
    return Math.round(value);
  }
  const raw = String(value ?? '').replace(/,/g, '').trim();
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 1000 || amount > 1e12) return null;
  return Math.round(amount);
}

export function displayPostcode(value) {
  const raw = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length < 5 || raw.length > 7) return String(value || '').toUpperCase().replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12);
  return `${raw.slice(0, -3)} ${raw.slice(-3)}`;
}

function normPostcode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function clip(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function safeCode(value) {
  return String(value || 'highlevel_error')
    .replace(/pit-[A-Za-z0-9._-]+/gi, 'pit')
    .replace(/bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'bearer')
    .replace(/[\w.+-]+@[\w.-]+/g, 'email')
    .replace(/\s+/g, ' ')
    .slice(0, 120);
}

export function isTestLead(lead) {
  if (!lead || typeof lead !== 'object') return false;
  if (lead.isTest === true || lead.is_test === true || lead.testMode === true || lead.testRun === true) return true;
  if (/^TEST-/i.test(String(lead.reference || ''))) return true;
  const blob = [lead.fullName, lead.firstName, lead.lastName, lead.companyName, lead.name, lead.notes].join('\n');
  return TEST_WORD.test(blob);
}

export function classifyLead(lead) {
  if (!lead || typeof lead !== 'object') return { action: 'skip', reason: 'empty' };
  if (lead.synthetic === true) return { action: 'skip', reason: 'verify' };
  const test = isTestLead(lead);
  const acceptance = lead.acceptance === true && test;
  if (test && !acceptance) return { action: 'skip', reason: 'test' };
  if (!clip(lead.reference, 120)) return { action: 'skip', reason: 'no_reference' };
  if (!cleanEmail(lead.email) && !toE164(lead.phone)) return { action: 'skip', reason: 'no_contact_key' };
  if (!SOURCES.includes(lead.source)) return { action: 'skip', reason: 'bad_source' };
  return { action: 'sync', acceptance };
}

export function splitName(lead) {
  const first = clip(lead.firstName, 80);
  const last = clip(lead.lastName, 80);
  if (first || last) return { firstName: first, lastName: last, name: clip([first, last].filter(Boolean).join(' '), 160) };
  const parts = clip(lead.fullName || lead.name, 160).split(' ').filter(Boolean);
  if (!parts.length) return { firstName: '', lastName: '', name: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '', name: parts[0] };
  return { firstName: parts[0], lastName: clip(parts.slice(1).join(' '), 80), name: parts.join(' ') };
}

export function sourceText(lead) {
  const ref = clip(lead.reference, 40);
  if (lead.stage === 'form_submitted' || lead.product === 'factfind') return clip(`Posfin website fact find ${ref}`, 200);
  if (lead.product === 'main_loan' || lead.product === 'bank_bridge') return clip(`Posfin website main-loan ${ref}`, 200);
  if (lead.product === 'acquisition' || lead.product === 'enquiry') return clip(`Posfin website enquiry ${ref}`, 200);
  return clip(`Posfin website ${String(lead.product || 'enquiry').replace(/_/g, ' ')} ${ref}`, 200);
}

export function tagsFor(lead) {
  const tags = [];
  if (lead.stage === 'form_submitted' || lead.product === 'factfind') tags.push('source:web-factfind', 'website form completed');
  else if (lead.product === 'main_loan' || lead.product === 'bank_bridge') tags.push('source:web-main-loan');
  else if (lead.product === 'acquisition' || lead.product === 'enquiry') tags.push('source:web-enquiry');
  else {
    tags.push('source:web-product');
    if (lead.product) tags.push(`source:web-${String(lead.product).replace(/_/g, '-').slice(0, 40)}`);
  }
  if (lead.pageSource && /contact|get-your-options|enquiry/i.test(String(lead.pageSource))) {
    if (!tags.includes('source:web-enquiry')) tags.push('source:web-enquiry');
  }
  if (lead.acceptance === true && isTestLead(lead)) tags.push('acceptance-test');
  return tags;
}

export function stageIdFor(lead, cfg = highlevelConfig()) {
  return lead.stage === 'form_submitted' ? cfg.stageForm : cfg.stageEnquiry;
}

function purposeText(lead) {
  const parts = [lead.purpose, lead.purposeHeadline, lead.purposeDetail]
    .map((part) => clip(part, 300))
    .filter(Boolean);
  const unique = [];
  for (const part of parts) {
    if (!unique.some((item) => item.toLowerCase() === part.toLowerCase())) unique.push(part);
  }
  return unique.join(' — ').slice(0, 500);
}

function primaryPostcode(lead) {
  return displayPostcode(lead.securityPostcode || lead.postalCode || lead.homePostcode || '');
}

function customField(key, value) {
  if (value === null || value === undefined || value === '') return null;
  return { key, fieldValue: value, field_value: value };
}

export function contactCustomFields(lead) {
  const fields = [];
  const add = (key, value) => {
    const field = customField(key, value);
    if (field) fields.push(field);
  };
  const postcode = primaryPostcode(lead);
  const security = normPostcode(lead.securityPostcode || lead.postalCode);
  const home = normPostcode(lead.homePostcode);
  const property = moneyNumber(lead.propertyValue);
  const loan = moneyNumber(lead.loanAmount);
  const purpose = purposeText(lead);
  add('contact.lead_reference', clip(lead.reference, 80));
  add('contact.postcode', postcode);
  if (security && home && security !== home) {
    add('contact.security_address_postcode', displayPostcode(lead.securityPostcode));
    add('contact.home_address_postcode', displayPostcode(lead.homePostcode));
  }
  if (property) {
    add('contact.market_value_of_security_property', property);
    add('contact.what_is_the_estimated_value_of_your_property', String(property));
  }
  if (loan) add('contact.amount_you_would_like_to_borrow', loan);
  add('contact.purpose', purpose);
  add('contact.what_is_the_purpose_of_the_bridging_loan', purpose);
  add('contact.campaign_name', clip(lead.utmCampaign, 150));
  add('contact.utm_source', clip(lead.utmSource, 100));
  add('contact.adgroup', clip(lead.adgroup, 150));
  return fields;
}

function contactBody(lead, existing, via) {
  const name = splitName(lead);
  const email = cleanEmail(lead.email);
  const phone = toE164(lead.phone);
  const existingEmail = cleanEmail(existing && existing.email);
  const existingPhone = toE164(existing && existing.phone);
  const body = {};
  if (name.firstName) body.firstName = name.firstName;
  if (name.lastName) body.lastName = name.lastName;
  if (name.name) body.name = name.name;
  if (email && (via !== 'phone' || !existingEmail || existingEmail === email)) body.email = email;
  if (phone && (via !== 'email' || !existingPhone || existingPhone === phone)) body.phone = phone;
  const address = clip(lead.address1, 200);
  const postcode = primaryPostcode(lead);
  const company = clip(lead.companyName, 120);
  if (address) body.address1 = address;
  if (postcode) body.postalCode = postcode;
  if (company) body.companyName = company;
  body.source = sourceText(lead);
  const fields = contactCustomFields(lead);
  if (fields.length) body.customFields = fields;
  return body;
}

function payloadOf(lead) {
  const keys = [
    'source', 'product', 'stage', 'reference', 'acceptance', 'isTest', 'synthetic',
    'fullName', 'firstName', 'lastName', 'email', 'phone', 'address1', 'securityPostcode',
    'homePostcode', 'postalCode', 'companyName', 'propertyValue', 'loanAmount', 'purpose',
    'purposeHeadline', 'purposeDetail', 'utmSource', 'utmCampaign', 'adgroup', 'notes', 'pageSource',
  ];
  const out = {};
  for (const key of keys) {
    if (lead[key] === true || lead[key] === false) out[key] = lead[key];
    else if (lead[key] !== undefined && lead[key] !== null && lead[key] !== '') out[key] = clip(lead[key], key === 'notes' ? 300 : 300);
  }
  out.source = lead.source;
  out.reference = clip(lead.reference, 120);
  out.acceptance = lead.acceptance === true;
  out.isTest = isTestLead(lead);
  return out;
}

export function factfindLead({ reference, answers, attribution, isTest, acceptance }) {
  const form = answers || {};
  const attr = attribution || {};
  return {
    source: 'web-factfind',
    product: 'factfind',
    stage: 'form_submitted',
    reference: clip(reference, 120),
    acceptance: acceptance === true,
    isTest: isTest === true,
    fullName: form.full_name,
    email: form.email,
    phone: form.phone,
    address1: form.security_address || form.property_address,
    securityPostcode: form.security_postcode,
    homePostcode: form.home_postcode,
    postalCode: form.security_postcode || form.home_postcode,
    companyName: form.company_name,
    propertyValue: form.property_value,
    loanAmount: form.loan_amount,
    purpose: form.purpose,
    purposeHeadline: form.purpose_headline,
    purposeDetail: form.purpose_detail,
    utmSource: attr.utm_source,
    utmCampaign: attr.utm_campaign,
    adgroup: attr.utm_content,
    notes: form.notes,
  };
}

export function intakeLead({ product, data, acceptance, synthetic }) {
  const form = data || {};
  return {
    source: 'web-lead',
    product: String(product || 'enquiry'),
    stage: 'new_enquiry',
    reference: clip(form.deal_ref, 120),
    acceptance: acceptance === true,
    synthetic: synthetic === true,
    fullName: form.borrower_full_name || [form.first_name, form.last_name].filter(Boolean).join(' '),
    firstName: form.first_name,
    lastName: form.last_name,
    email: form.email,
    phone: form.mobile || form.phone,
    address1: form.property_address || form.site_address || form.security_address,
    securityPostcode: form.security_postcode || form.postcode,
    homePostcode: form.home_postcode,
    postalCode: form.postcode || form.security_postcode,
    companyName: form.company_name || form.company || form.owning_company_name,
    propertyValue: form.property_value || form.scheme_value || form.gdv_estimate_gbp,
    loanAmount: form.loan_amount || form.loan_needed || form.loan_size_gbp || form.full_loan_required,
    purpose: form.loan_purpose || form.purpose_of_funds || form.purpose,
    utmSource: form.utm_source,
    utmCampaign: form.utm_campaign,
    adgroup: form.utm_content || form.adgroup,
    notes: form.notes,
    pageSource: form.page_source,
  };
}

export function intakeSyncDecision(saved, input = {}) {
  if (input.synthetic) return { action: 'skip', reason: 'verify' };
  if (!saved || saved.declined || saved.partial || !saved.firstCompletion) return { action: 'skip', reason: 'not_complete' };
  return { action: 'sync', lead: intakeLead(input) };
}

export function acquisitionLead(data, reference, acceptance) {
  const form = data || {};
  return {
    source: 'web-acquisition',
    product: 'acquisition',
    stage: 'new_enquiry',
    reference: clip(reference, 120),
    acceptance: acceptance === true,
    fullName: form.name,
    email: form.email,
    phone: form.phone,
    companyName: form.company,
    loanAmount: form.ticket,
    purpose: [form.type, form.target].filter(Boolean).join(' — '),
    address1: form.target,
    notes: form.brief,
    pageSource: 'acquisition-finance',
  };
}

function tagsOf(contact) {
  const tags = contact && Array.isArray(contact.tags) ? contact.tags : [];
  return tags.map((tag) => (typeof tag === 'string' ? tag : tag && (tag.name || tag.tag) || '')).filter(Boolean);
}

function pickContact(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.contact && data.contact.id) return data.contact;
  if (Array.isArray(data.contacts) && data.contacts[0] && data.contacts[0].id) return data.contacts[0];
  if (data.id && (data.phone || data.email || data.firstName || data.name || data.tags)) return data;
  return null;
}

function opportunitiesOf(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.opportunities)) return data.opportunities;
  return [];
}

async function request(fetcher, url, options, ms = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    return await fetcher(url, { ...options, signal: ac.signal });
  } finally {
    clearTimeout(timer);
  }
}

function makeClient(cfg, fetcher) {
  async function send(method, path, body) {
    let response;
    try {
      response = await request(fetcher, `${API_ROOT}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Version: LOCATION_HEADER,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      const wrapped = new Error('highlevel_network');
      wrapped.status = 0;
      wrapped.code = error && error.name === 'AbortError' ? 'timeout' : 'network';
      throw wrapped;
    }
    const text = await response.text();
    let data = {};
    if (text) {
      try { data = JSON.parse(text); } catch { data = {}; }
    }
    if (!response.ok) {
      const wrapped = new Error('highlevel_http');
      wrapped.status = response.status;
      const raw = data.message || data.error || data.msg || (Array.isArray(data.errors) ? JSON.stringify(data.errors) : '') || `http_${response.status}`;
      wrapped.code = safeCode(raw);
      const retryAfter = Number(response.headers && response.headers.get && response.headers.get('retry-after'));
      if (Number.isFinite(retryAfter)) wrapped.retryAfter = retryAfter;
      throw wrapped;
    }
    return data;
  }
  return {
    locationId: cfg.locationId,
    get: (path) => send('GET', path),
    post: (path, body) => send('POST', path, body),
    put: (path, body) => send('PUT', path, body),
    del: (path) => send('DELETE', path),
  };
}

async function ensureLeadReference(client, locationId) {
  if (leadReferenceReadyFor === locationId) return;
  const listed = await client.get(`/locations/${encodeURIComponent(locationId)}/customFields?model=contact`);
  const fields = listed.customFields || listed.fields || [];
  const found = fields.find((field) => field.fieldKey === 'contact.lead_reference' || field.fieldKey === 'lead_reference');
  if (!found) {
    try {
      await client.post(`/locations/${encodeURIComponent(locationId)}/customFields`, {
        name: 'Lead Reference', dataType: 'TEXT', model: 'contact',
      });
    } catch (error) {
      if (!(error.status === 400 && /exist|duplicate|already/i.test(String(error.code || '')))) throw error;
    }
  }
  leadReferenceReadyFor = locationId;
}

async function findContact(client, phone, email) {
  if (phone) {
    const duplicate = pickContact(await client.get(`/contacts/search/duplicate?locationId=${encodeURIComponent(client.locationId)}&number=${encodeURIComponent(phone)}`));
    if (duplicate) return { contact: duplicate, via: 'phone' };
    const searched = pickContact(await client.post('/contacts/search', {
      locationId: client.locationId, page: 1, pageLimit: 5,
      filters: [{ field: 'phone', operator: 'eq', value: phone }],
    }));
    if (searched && toE164(searched.phone) === phone) return { contact: searched, via: 'phone' };
  }
  if (email) {
    const duplicate = pickContact(await client.get(`/contacts/search/duplicate?locationId=${encodeURIComponent(client.locationId)}&email=${encodeURIComponent(email)}`));
    if (duplicate) return { contact: duplicate, via: 'email' };
    const searched = pickContact(await client.post('/contacts/search', {
      locationId: client.locationId, page: 1, pageLimit: 5,
      filters: [{ field: 'email', operator: 'eq', value: email }],
    }));
    if (searched && cleanEmail(searched.email) === email) return { contact: searched, via: 'email' };
  }
  return null;
}

async function writeContact(client, method, path, body) {
  try {
    return await client[method](path, body);
  } catch (error) {
    if (error.status === 422 && body && body.customFields) {
      console.error('highlevel_custom_fields_rejected', safeCode(error.code));
      const { customFields, ...rest } = body;
      return client[method](path, rest);
    }
    throw error;
  }
}

function shouldSetStage(current, target, cfg) {
  if (!current || current === target) return true;
  return current === cfg.stageEnquiry && target === cfg.stageForm;
}

async function upsertOpportunity(client, cfg, lead, contactId) {
  const target = stageIdFor(lead, cfg);
  const loan = moneyNumber(lead.loanAmount);
  const name = clip(lead.reference, 255);
  let existing = null;
  let searchFailed = false;
  try {
    const found = await client.get(`/opportunities/search?location_id=${encodeURIComponent(cfg.locationId)}&pipeline_id=${encodeURIComponent(cfg.pipelineId)}&contact_id=${encodeURIComponent(contactId)}&status=open`);
    existing = opportunitiesOf(found).find((row) => (row.pipelineId || row.pipeline_id || cfg.pipelineId) === cfg.pipelineId) || opportunitiesOf(found)[0] || null;
  } catch (error) {
    searchFailed = true;
    console.error('highlevel_opportunity_search_failed', safeCode(error.code || error.message));
  }
  const opportunityFields = loan ? [customField('opportunity.loan_requested', loan)] : [];
  const base = {
    locationId: cfg.locationId,
    pipelineId: cfg.pipelineId,
    contactId,
    name,
    ...(loan ? { monetaryValue: loan } : {}),
    ...(opportunityFields.length ? { customFields: opportunityFields } : {}),
  };
  const send = async (body, upsert) => {
    const path = body.id || upsert ? '/opportunities/upsert' : '/opportunities/';
    const payload = { ...body };
    delete payload.upsert;
    try { return await client.post(path, payload); }
    catch (error) {
      if (error.status === 422 && payload.customFields) {
        const { customFields, ...rest } = payload;
        return client.post(path, rest);
      }
      throw error;
    }
  };
  if (existing && existing.id) {
    const current = existing.pipelineStageId || existing.pipeline_stage_id || '';
    const body = { ...base, id: existing.id };
    if (shouldSetStage(current, target, cfg)) body.pipelineStageId = target;
    const saved = await send(body);
    const opportunity = saved.opportunity || saved;
    return { id: opportunity.id || existing.id, stageId: body.pipelineStageId || current };
  }
  // A failed search must not open a second opportunity or pull a later stage backwards.
  if (searchFailed) {
    const saved = await send(base, true);
    const opportunity = saved.opportunity || saved;
    return { id: opportunity.id, stageId: target };
  }
  const created = await send({ ...base, pipelineStageId: target, status: 'open' });
  const opportunity = created.opportunity || created;
  return { id: opportunity.id, stageId: target };
}

function failure(error) {
  const status = error && error.status || 0;
  return {
    ok: false,
    retry: true,
    status,
    error: safeCode(error && (error.code || error.message)),
    retryAfter: error && error.retryAfter || 0,
    reference: '',
    acceptance: false,
  };
}

export async function syncHighlevelLead(lead, env = process.env, fetcher = fetch) {
  const decision = classifyLead(lead);
  if (decision.action !== 'sync') return { ok: false, retry: false, error: decision.reason, reference: lead && lead.reference, acceptance: false };
  const cfg = highlevelConfig(env);
  const ready = { ...lead, acceptance: decision.acceptance };
  if (!cfg.configured) return { ok: false, retry: true, error: 'not_configured', reference: ready.reference, acceptance: ready.acceptance };
  const client = makeClient(cfg, fetcher);
  const phone = toE164(ready.phone);
  const email = cleanEmail(ready.email);
  try {
    try { await ensureLeadReference(client, cfg.locationId); }
    catch (error) { console.error('highlevel_field_setup_failed', safeCode(error.code || error.message)); }
    const found = await findContact(client, phone, email);
    if (ready.acceptance && found && !tagsOf(found.contact).includes('acceptance-test')) {
      return { ok: false, retry: false, error: 'acceptance_existing_contact', reference: ready.reference, acceptance: true };
    }
    const body = contactBody(ready, found && found.contact, found && found.via);
    let saved;
    let created = false;
    if (found) {
      saved = await writeContact(client, 'put', `/contacts/${encodeURIComponent(found.contact.id)}`, body);
    } else if (ready.acceptance) {
      try {
        saved = await writeContact(client, 'post', '/contacts/', { ...body, locationId: cfg.locationId, tags: tagsFor(ready) });
        created = true;
      } catch (error) {
        if (error.status === 400 && /duplicat/i.test(String(error.code || ''))) {
          return { ok: false, retry: false, error: 'acceptance_existing_contact', reference: ready.reference, acceptance: true };
        }
        throw error;
      }
    } else {
      saved = await writeContact(client, 'post', '/contacts/upsert', { ...body, locationId: cfg.locationId });
      created = saved && saved.new === true;
    }
    const contact = pickContact(saved) || (found && found.contact);
    const contactId = contact && contact.id;
    if (!contactId) return { ok: false, retry: true, error: 'no_contact_id', reference: ready.reference, acceptance: ready.acceptance };
    await client.post(`/contacts/${encodeURIComponent(contactId)}/tags`, { tags: tagsFor(ready) });
    const opportunity = await upsertOpportunity(client, cfg, ready, contactId);
    if (!opportunity.id) return { ok: false, retry: true, error: 'no_opportunity_id', reference: ready.reference, acceptance: ready.acceptance, contactId };
    return {
      ok: true,
      retry: false,
      reference: ready.reference,
      acceptance: ready.acceptance === true,
      contactId,
      opportunityId: opportunity.id,
      stageId: opportunity.stageId,
      created,
    };
  } catch (error) {
    return { ...failure(error), reference: ready.reference, acceptance: ready.acceptance === true };
  }
}

export async function tidyHighlevel(lead, env = process.env, fetcher = fetch) {
  const cfg = highlevelConfig(env);
  if (!lead || lead.acceptance !== true || !isTestLead(lead)) return { ok: false, retry: false, error: 'not_acceptance' };
  if (!cfg.configured) return { ok: false, retry: true, error: 'not_configured' };
  const contactId = clip(lead.contactId, 80);
  if (!contactId) return { ok: false, retry: false, error: 'no_contact' };
  const client = makeClient(cfg, fetcher);
  try {
    let contact;
    try {
      contact = pickContact(await client.get(`/contacts/${encodeURIComponent(contactId)}`));
    } catch (error) {
      if (error.status === 404) return { ok: true, providerId: `${contactId}:gone` };
      throw error;
    }
    const name = [contact && contact.firstName, contact && contact.lastName, contact && contact.name, contact && contact.source, lead.reference].join(' ');
    if (!contact || !tagsOf(contact).includes('acceptance-test') || !TEST_WORD.test(name)) {
      console.error('highlevel_tidy_refused', JSON.stringify({ reference: clip(lead.reference, 40) }));
      return { ok: false, retry: false, error: 'tidy_refused' };
    }
    if (lead.opportunityId) {
      try { await client.del(`/opportunities/${encodeURIComponent(lead.opportunityId)}`); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    try { await client.del(`/contacts/${encodeURIComponent(contactId)}`); }
    catch (error) { if (error.status !== 404) throw error; }
    return { ok: true, providerId: `${contactId}:${lead.opportunityId || 'none'}` };
  } catch (error) {
    return { ok: false, retry: true, error: safeCode(error.code || error.message), status: error.status || 0 };
  }
}

async function rpc(env, fetcher, name, args) {
  const cfg = highlevelConfig(env);
  const response = await request(fetcher, `${cfg.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args || {}),
  });
  const text = await response.text();
  if (response.status === 404 || (/PGRST202|PGRST205|42P01|highlevel_lead/i.test(text) && response.status >= 400 && response.status < 500)) {
    const error = new Error('outbox_missing');
    error.missing = true;
    throw error;
  }
  if (!response.ok) throw new Error('outbox_storage_unavailable');
  if (!text) return null;
  return JSON.parse(text);
}

async function enqueue(lead, env, fetcher) {
  const cfg = highlevelConfig(env);
  if (!cfg.outbox) return { ok: false, reason: 'outbox_not_configured' };
  if (!REFERENCE.test(lead.reference || '')) return { ok: false, reason: 'bad_reference' };
  try {
    await rpc(env, fetcher, 'highlevel_lead_enqueue', {
      p_source: lead.source,
      p_reference: lead.reference,
      p_payload: payloadOf(lead),
    });
    return { ok: true };
  } catch (error) {
    if (error.missing) return { ok: false, missing: true };
    console.error('highlevel_enqueue_failed', safeCode(error.message));
    return { ok: false, reason: 'enqueue_failed' };
  }
}

function finishBody(row, outcome, providerId, contactId, opportunityId, retrySeconds, errorCode) {
  return {
    p_id: row.id,
    p_lease_id: row.lease_id,
    p_result: outcome,
    p_provider_id: providerId,
    p_contact_id: contactId,
    p_opportunity_id: opportunityId,
    p_retry_seconds: Math.min(Math.max(retrySeconds || 60, 30), 3600),
    p_error: errorCode,
  };
}

export async function drainHighlevel(env = process.env, fetcher = fetch) {
  const cfg = highlevelConfig(env);
  const empty = { ok: true, skipped: true, reason: 'not_configured', claimed: 0, sent: 0, tidied: 0, failed: 0, overdue: false, results: [] };
  if (!cfg.configured) return empty;
  if (!cfg.outbox) return { ...empty, reason: 'outbox_not_configured' };
  let rows;
  try {
    rows = await rpc(env, fetcher, 'highlevel_lead_claim', { p_limit: 4 });
  } catch (error) {
    if (error.missing) {
      console.error('highlevel_outbox_missing');
      return { ...empty, reason: 'outbox_missing' };
    }
    console.error('highlevel_outbox_claim_failed', safeCode(error.message));
    return { ok: false, skipped: false, reason: 'claim_failed', claimed: 0, sent: 0, tidied: 0, failed: 1, overdue: true, results: [] };
  }
  const list = Array.isArray(rows) ? rows : [];
  const result = { ok: true, skipped: false, claimed: list.length, sent: 0, tidied: 0, suppressed: 0, failed: 0, unrecorded: 0, overdue: false, results: [] };
  for (const row of list) {
    const lead = { ...(row.payload || {}), reference: row.reference, contactId: row.contact_id, opportunityId: row.opportunity_id };
    let outcome = 'unknown';
    let providerId = null;
    let errorCode = 'highlevel_error';
    let retrySeconds = 60 * Math.pow(2, Math.max(0, (row.attempts || 1) - 1));
    let contactId = row.contact_id || null;
    let opportunityId = row.opportunity_id || null;
    let synced = null;
    try {
      if (row.job === 'tidy_due' || row.job === 'tidy') {
        const tidied = await tidyHighlevel({ ...lead, acceptance: true }, env, fetcher);
        if (tidied.ok) {
          outcome = 'tidied';
          providerId = tidied.providerId;
        } else if (tidied.retry) {
          outcome = 'rejected';
          errorCode = tidied.error || 'tidy_failed';
        } else {
          outcome = 'suppressed';
          errorCode = tidied.error || 'tidy_refused';
        }
      } else {
        const decision = classifyLead(lead);
        if (decision.action !== 'sync') {
          outcome = 'suppressed';
          errorCode = decision.reason;
        } else {
          synced = await syncHighlevelLead({ ...lead, acceptance: decision.acceptance }, env, fetcher);
          contactId = synced.contactId || contactId;
          opportunityId = synced.opportunityId || opportunityId;
          if (synced.ok && decision.acceptance) {
            outcome = 'tidy_scheduled';
            providerId = `${contactId}:${opportunityId}`;
          } else if (synced.ok) {
            outcome = 'sent';
            providerId = `${contactId}:${opportunityId}`;
          } else if (!synced.retry) {
            outcome = 'suppressed';
            errorCode = synced.error || 'suppressed';
          } else {
            outcome = synced.status >= 400 && synced.status < 500 ? 'rejected' : 'unknown';
            errorCode = synced.error || outcome;
            if (synced.retryAfter) retrySeconds = Math.max(retrySeconds, synced.retryAfter);
          }
        }
      }
    } catch (error) {
      outcome = 'unknown';
      errorCode = safeCode(error.message);
    }
    if (outcome === 'sent' || outcome === 'tidy_scheduled') result.sent++;
    else if (outcome === 'tidied') result.tidied++;
    else if (outcome === 'suppressed') result.suppressed++;
    else {
      result.failed++;
      const age = Date.now() - new Date(row.created_at).getTime();
      if (age > 2 * 60 * 1000) result.overdue = true;
    }
    result.results.push({
      reference: row.reference,
      ok: outcome === 'sent' || outcome === 'tidy_scheduled' || outcome === 'tidied',
      acceptance: !!(synced && synced.acceptance) || row.job === 'tidy_due',
      contactId,
      opportunityId,
    });
    try {
      const recorded = await rpc(env, fetcher, 'highlevel_lead_finish', finishBody(row, outcome, providerId, contactId, opportunityId, retrySeconds, errorCode));
      if (recorded !== true) throw new Error('lost_lease');
    } catch {
      result.ok = false;
      result.unrecorded++;
    }
  }
  if (result.failed) result.ok = false;
  return result;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function queueHighlevelLead(lead, env = process.env, fetcher = fetch) {
  try {
    const decision = classifyLead(lead);
    if (decision.action !== 'sync') return { status: 'skipped', reason: decision.reason };
    if (localBackend(env) && env.HIGHLEVEL_ALLOW_LOCAL !== 'true') return { status: 'skipped', reason: 'local' };
    const ready = { ...payloadOf(lead), acceptance: decision.acceptance, isTest: isTestLead(lead) };
    let queued = { ok: false };
    try { queued = await enqueue(ready, env, fetcher); }
    catch (error) { console.error('highlevel_enqueue_failed', safeCode(error.message)); }
    const pending = (async () => {
      const cfg = highlevelConfig(env);
      if (!cfg.configured) {
        console.error('highlevel_not_configured', JSON.stringify({ source: ready.source, reference: ready.reference, queued: queued.ok === true }));
        return { status: 'not_configured' };
      }
      if (queued.missing) console.error('highlevel_outbox_missing', JSON.stringify({ source: ready.source, reference: ready.reference }));
      const ran = queued.ok
        ? await drainHighlevel(env, fetcher)
        : { results: [await syncHighlevelLead(ready, env, fetcher)] };
      if (env.VERCEL_ENV === 'preview' && ready.acceptance === true) {
        const mine = (ran.results || []).find((row) => row.reference === ready.reference && row.ok && row.contactId);
        if (mine) {
          await delay(Number(env.HIGHLEVEL_PREVIEW_TIDY_MS || 30000));
          await tidyHighlevel({ ...ready, contactId: mine.contactId, opportunityId: mine.opportunityId, acceptance: true }, env, fetcher);
        }
      }
      return ran;
    })().catch((error) => {
      console.error('highlevel_background_failed', safeCode(error && error.message));
      return { status: 'failed' };
    });
    try { waitUntil(pending); } catch { /* local tests have no request scope */ }
    return { status: queued.ok ? 'queued' : 'inline', pending };
  } catch (error) {
    console.error('highlevel_schedule_failed', safeCode(error && error.message));
    return { status: 'failed' };
  }
}
