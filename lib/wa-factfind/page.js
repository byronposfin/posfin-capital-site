// Private fact-find page and the short demo. Neither is a full application.
import { validate } from '../ff-schema.js';
import { isLand } from '../ff-land.js';
import { BROKER_LINE, FACTFIND_LINE, FIRM_LINE, PORTAL_HOLD, WARNING_LINE } from './copy.js';
import { LINK_FIELDS, outstanding } from './engine.js';

const CHAT_ROWS = [
  ['full_name', 'Name'],
  ['phone', 'Mobile'],
  ['email', 'Email'],
  ['security_postcode', 'Postcode'],
  ['property_value', 'Property value'],
  ['loan_amount', 'Amount needed'],
  ['purpose', 'Purpose'],
  ['timescale', 'When funds are needed'],
  ['first_charge_status', 'Mortgage'],
  ['first_charge_balance', 'Mortgage balance'],
  ['home_same_as_security', 'Your home'],
];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function pounds(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return `£${Math.round(n).toLocaleString('en-GB')}`;
}

function show(key, value) {
  if (value == null || value === '') return '';
  if (key === 'property_value' || key === 'loan_amount' || key === 'first_charge_balance') return pounds(value);
  if (key === 'contact_consent') return value === true ? 'Yes' : 'No';
  return String(value);
}

export function applyPosted(answers, posted) {
  const patch = {};
  const source = posted || {};
  for (const field of LINK_FIELDS) {
    if (field.key === 'asset_type' && isLand({ asset_type: source[field.key] })) continue;
    const raw = source[field.key];
    if (raw == null || String(raw).trim() === '') continue;
    patch[field.key] = String(raw).trim();
  }
  const parsed = validate({ ...(answers || {}), ...patch }, false, false);
  if (!parsed || (parsed.errors && parsed.errors._)) return { ...(answers || {}) };
  const next = { ...parsed.clean };
  if (answers && (answers.contact_consent === true || answers.contact_consent === false)) next.contact_consent = answers.contact_consent;
  return next;
}

function css() {
  return `*{box-sizing:border-box}body{margin:0;background:#faf8f3;color:#1c184f;font:16px/1.5 Georgia,serif}main{max-width:720px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;gap:16px;align-items:baseline}h1{font-size:28px;margin:8px 0}p{margin:8px 0}.card{background:#fff;border:1px solid #e5e1d6;border-top:4px solid #00b5b0;padding:18px;margin:16px 0}.row{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #eee;padding:8px 0}.row b{font-weight:600;text-align:right}.warn{background:#fff3d9;border-left:4px solid #d59b27;padding:12px 14px}.muted{color:#626071;font-size:14px}label{display:block;margin:12px 0 4px;font-size:14px}input,select{width:100%;padding:10px;border:1px solid #cfc9b8;background:#fff;font:16px/1.4 Georgia,serif;color:#1c184f}button{background:#008f8a;color:#fff;border:0;padding:12px 16px;font:16px Georgia,serif;cursor:pointer}footer{font-size:13px;color:#626071}ul{margin:8px 0;padding-left:18px}`;
}

function passportNote(passport) {
  if (passport === 'received') return `Passport photo received. ${PORTAL_HOLD}`;
  return `Passport photo still needed on WhatsApp before your portal can open. ${PORTAL_HOLD}`;
}

export function renderLinkPage({ slug, token, state, saved = false }) {
  const answers = (state && state.answers) || {};
  const rows = CHAT_ROWS.map(([key, label]) => {
    const value = show(key, answers[key]);
    return value ? `<div class="row"><span>${esc(label)}</span><b>${esc(value)}</b></div>` : '';
  }).join('');
  const open = outstanding(answers);
  const fields = LINK_FIELDS.filter((field) => open.includes(field.key)).map((field) => {
    if (field.options) {
      const options = field.options.map((option) => `<option value="${esc(option)}">${esc(option)}</option>`).join('');
      return `<label for="${esc(field.key)}">${esc(field.label)}</label><select id="${esc(field.key)}" name="${esc(field.key)}"><option value="">Select</option>${options}</select>`;
    }
    const type = field.type === 'date' ? 'date' : 'text';
    return `<label for="${esc(field.key)}">${esc(field.label)}</label><input id="${esc(field.key)}" name="${esc(field.key)}" type="${type}">`;
  }).join('');
  const form = fields
    ? `<form method="post" action="/f/${esc(slug)}/${esc(token)}"><h2>Still to answer</h2><p class="muted">These are the smaller questions. This is not an application.</p>${fields}<p><button type="submit">Save these answers</button></p></form>`
    : '<p>Those smaller questions are filled in. A broker still needs to review them with you.</p>';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Your fact find · ${FIRM_LINE}</title><style>${css()}</style></head><body><main><header><strong>Posfin</strong><span class="muted">${esc(FIRM_LINE)}</span></header><h1>Your fact find</h1><p>${esc(FACTFIND_LINE)}</p><p class="warn">${esc(WARNING_LINE)}</p><article class="card"><h2>Already noted</h2>${rows || '<p>Nothing is filled in yet.</p>'}<p class="muted">${esc(passportNote(state && state.passport))}</p>${saved ? '<p>Saved.</p>' : ''}</article><article class="card">${form}</article><footer><p>${esc(BROKER_LINE)}</p><p>${esc(FIRM_LINE)}</p><p>${esc(WARNING_LINE)}</p></footer></main></body></html>`;
}

export function renderMissing() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Link not valid</title><style>${css()}</style></head><body><main><h1>This link is not valid</h1><p>Ask Lizzy on WhatsApp for a fresh fact-find link.</p><footer><p>${esc(FIRM_LINE)}</p><p>${esc(WARNING_LINE)}</p></footer></main></body></html>`;
}
