// Appends one Meta instant-form lead to the Master CRM "Raw Leads" tab.
// Runs only when META_LEAD_NOTIFY=true, META_RAW_LEADS_SHEET_ID is set, and a
// Google service-account secret is present. The secret is read, in order, from
// META_LEADGEN_GOOGLE_SA_JSON, GOOGLE_SA_B64, GOOGLE_SERVICE_ACCOUNT_JSON.
// The deployed meta-leadgen function looks at its own secret separately.
// Set that secret as GOOGLE_SHEETS_CREDENTIALS only if the worker sheet id is
// left unset, so the same lead is not appended twice.

function parseServiceAccount(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    const json = text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8');
    const parsed = JSON.parse(json);
    const email = String(parsed.client_email || '').trim();
    const key = String(parsed.private_key || '').replace(/\\n/g, '\n').trim();
    if (!email || !key.includes('PRIVATE KEY')) return null;
    return { email, key };
  } catch {
    return null;
  }
}

export function metaSheetCredentials(env = process.env) {
  return parseServiceAccount(env.META_LEADGEN_GOOGLE_SA_JSON)
    || parseServiceAccount(env.GOOGLE_SA_B64)
    || parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
}

export function metaSheetConfig(env = process.env) {
  const id = String(env.META_RAW_LEADS_SHEET_ID || '').trim();
  const creds = metaSheetCredentials(env);
  const ok = env.META_LEAD_NOTIFY === 'true' && /^[a-zA-Z0-9_-]{20,}$/.test(id) && !!creds;
  return { ok, id, email: creds ? creds.email : '', key: creds ? creds.key : '' };
}

export function columnLetter(count) {
  let n = count;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function findColumn(headers, names) {
  const cells = (headers || []).map((cell) => String(cell || '').trim().toLowerCase());
  for (const name of names) {
    const exact = cells.indexOf(name);
    if (exact >= 0) return exact;
  }
  for (const name of names) {
    const loose = cells.findIndex((cell) => cell.includes(name) && !/campaign|form|adset|ad set/.test(cell));
    if (loose >= 0) return loose;
  }
  return -1;
}

function clean(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function rawLeadRow(headers, payload) {
  const width = Math.max((headers || []).length, 1);
  const row = Array(width).fill('');
  const put = (names, value) => {
    const index = findColumn(headers, names);
    if (index >= 0) row[index] = value;
  };
  put(['received', 'created', 'date'], clean(payload.created_at, 40));
  put(['lead id', 'lead_id', 'id'], clean(payload.lead_id, 40));
  put(['full name', 'name'], clean(payload.full_name, 120));
  put(['email'], clean(payload.email, 160));
  put(['phone', 'mobile'], clean(payload.phone, 40));
  put(['source'], clean(payload.source, 40));
  put(['form'], clean(payload.form_name, 80));
  put(['campaign'], clean(payload.campaign_name, 80));
  put(['status'], payload.is_test ? 'test' : 'new');
  put(['notes', 'note'], payload.is_test ? 'TEST LEAD — DO NOT CONTACT' : 'Meta instant form');
  const placed = row.some((cell) => cell);
  return placed ? row : null;
}

export async function appendRawLead(cfg, payload, client) {
  const sheets = client;
  const headerRows = await sheets.get(`'Raw Leads'!1:1`);
  const headers = (headerRows && headerRows[0]) || [];
  const row = rawLeadRow(headers, payload);
  if (!row) return { ok: false, reason: 'headers_unrecognised' };
  const end = columnLetter(row.length);
  const range = await sheets.append(`'Raw Leads'!A:${end}`, row);
  return { ok: true, range: range || '' };
}

export async function googleRawLeadClient(cfg) {
  const { google } = await import('googleapis');
  const auth = new google.auth.JWT({
    email: cfg.email,
    key: cfg.key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  return {
    async get(range) {
      const response = await sheets.spreadsheets.values.get({ spreadsheetId: cfg.id, range });
      return response.data.values || [];
    },
    async append(range, values) {
      const response = await sheets.spreadsheets.values.append({
        spreadsheetId: cfg.id,
        range,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [values] },
      });
      return (response.data.updates && response.data.updates.updatedRange) || '';
    },
  };
}
