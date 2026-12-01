import { COLUMNS, PARKED, COMPLETED, assumedFee, isTestLead, selectLeads } from './pipeline.js';

export const STAGE_IDS = COLUMNS.map((column) => column.id).concat([PARKED.id, COMPLETED.id]);

const STAGE_ALIAS = { raw: 'raw_lead', opener: 'opener_sent', new: 'new_triage' };

const RANK = {
  raw_lead: 1,
  opener_sent: 2,
  new_triage: 3,
  contacting: 4,
  fact_find: 5,
  lor_requested: 6,
  el_issued: 7,
  el_sent: 8,
  el_signed: 9,
  completed: 10,
  parked: 0,
};

export const MILESTONES = {
  fact_find_completed: { stage: 'fact_find', label: 'Fact find completed' },
  lor_built: { stage: 'fact_find', label: 'LOR built' },
  lor_sent: { stage: 'lor_requested', label: 'LOR sent' },
  terms_received: { stage: 'el_issued', label: 'Terms received' },
  el_sent: { stage: 'el_sent', label: 'EL sent' },
  el_signed: { stage: 'el_signed', label: 'EL signed' },
  valuation_booked: { stage: 'el_signed', label: 'Valuation booked' },
  valuation_done: { stage: 'el_signed', label: 'Valuation done' },
  legals_instructed: { stage: 'el_signed', label: 'Legals instructed' },
  completion: { stage: 'completed', label: 'Completion' },
};

export function canonicalStage(value) {
  const raw = String(value || '').trim();
  return STAGE_ALIAS[raw] || raw;
}

export function stageKnown(value) {
  return STAGE_IDS.includes(canonicalStage(value));
}

export function furtherStage(current, incoming) {
  if (incoming === 'parked') return 'parked';
  if (current === 'parked' || current === 'completed') return current;
  const left = RANK[current] || 0;
  const right = RANK[incoming] || 0;
  return right > left ? incoming : current;
}

export function stageForMilestone(name) {
  const key = String(name || '').trim().toLowerCase();
  const found = MILESTONES[key];
  if (!found) return null;
  return { milestone: key, stage: found.stage, label: found.label };
}

export function phoneKey(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('44') && digits.length > 10) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length >= 10 ? digits : '';
}

export function emailKey(email) {
  const value = String(email || '').trim().toLowerCase();
  return value.includes('@') ? value : '';
}

export function isTestCase(row) {
  const ref = String(row && (row.case_ref || row.caseRef) || '');
  if (ref.startsWith('TEST-')) return true;
  return isTestLead(row || {});
}

function shortOwner(value) {
  const text = String(value || '').trim();
  if (text === 'Chris Shipton') return 'Chris';
  return text;
}

function moneyOrNull(value) {
  if (value && typeof value === 'object') return moneyOrNull(value.gross);
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function stageFromRegister(row) {
  const stage = String(row && row.stage || '').replace(/\s+/g, ' ').trim();
  const status = String(row && row.status || '').replace(/\s+/g, ' ').trim();
  const blob = `${stage} ${status}`.toLowerCase();
  if (/closed|dormant|completed/.test(blob) && !/completion pending/.test(blob)) {
    return { stage: 'completed', substatus: stage || status };
  }
  if (/completion/.test(blob)) return { stage: 'el_signed', substatus: 'Completion pending' };
  if (/legal/.test(blob)) return { stage: 'el_signed', substatus: 'Legals' };
  if (/valuation/.test(blob)) return { stage: 'el_signed', substatus: 'Valuation' };
  if (/el signed|application/.test(blob)) return { stage: 'el_signed', substatus: stage || 'EL signed' };
  if (/terms/.test(blob)) return { stage: 'el_issued', substatus: stage || 'Terms received' };
  if (/placement|lor sent|lor requested/.test(blob)) return { stage: 'lor_requested', substatus: stage || 'Placement' };
  if (/pre-lor|pre lor|packaging|fact find|factfind/.test(blob)) return { stage: 'fact_find', substatus: stage || 'Fact find' };
  if (/park|declin|on hold|dead|ghost/.test(blob)) return { stage: 'parked', reason: stage || status };
  if (/opener/.test(blob)) return { stage: 'opener_sent', substatus: stage };
  if (/triage|qualify/.test(blob)) return { stage: 'new_triage', substatus: stage };
  if (/contact/.test(blob)) return { stage: 'contacting', substatus: stage };
  if (!stage || /raw|enquiry|inquiry|^lead$/.test(blob)) return { stage: 'raw_lead', substatus: stage };
  return { stage: 'fact_find', substatus: stage, unmapped: true };
}

export function cardFromRegister(row) {
  const caseRef = String(row && (row.case_ref || row.caseRef) || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/.test(caseRef)) return null;
  const mapped = stageFromRegister(row);
  const flags = [];
  if (mapped.unmapped) flags.push('Status not in the map');
  const status = String(row.status || '');
  if (/at risk/i.test(status)) flags.push('At risk');
  if (/urgent/i.test(status)) flags.push('Live urgent');
  const test = isTestCase(row);
  if (test) flags.push('Test lead');
  const loan = moneyOrNull(row.loan_amount || row.loan || row.external_refs);
  return {
    id: `case:${caseRef}`,
    caseRef,
    name: String(row.case_label || row.name || caseRef).slice(0, 160),
    email: row.email || '',
    phone: row.phone || '',
    stage: mapped.stage,
    substatus: mapped.substatus || '',
    reason: mapped.reason || '',
    owner: shortOwner(row.owner || row.owner_label || row.case_owner_label || ''),
    lender: row.existing_lender_label || '',
    loan,
    loanLabel: '',
    feeVerified: null,
    feeAssumed: assumedFee(loan, mapped.stage),
    nextAction: String(row.next_action_summary || row.next_action || '').slice(0, 400),
    driveUrl: '',
    flags,
    isTest: test,
    source: 'case-register',
    linked: [],
    history: [{ source: 'pipeline.case_register', stage: mapped.stage, note: stageNote(row) }],
  };
}

function stageNote(row) {
  return [row.stage, row.status].map((part) => String(part || '').trim()).filter(Boolean).join(' · ') || 'Register case';
}

function remember(index, card) {
  if (card.caseRef) index.byRef.set(card.caseRef.toUpperCase(), card);
  const email = emailKey(card.email);
  const phone = phoneKey(card.phone);
  if (email && !card.isTest) {
    const list = index.byEmail.get(email) || [];
    list.push(card);
    index.byEmail.set(email, list);
  }
  if (phone && !card.isTest) {
    const list = index.byPhone.get(phone) || [];
    list.push(card);
    index.byPhone.set(phone, list);
  }
}

export function linkLeadsToCases(leadCards, caseCards, storedLinks = []) {
  const cases = caseCards.map((card) => ({ ...card, flags: card.flags.slice(), history: card.history.slice(), linked: card.linked.slice() }));
  const leads = leadCards.map((card) => ({ ...card, flags: (card.flags || []).slice(), history: (card.history || []).slice(), linked: (card.linked || []).slice() }));
  const index = { byRef: new Map(), byEmail: new Map(), byPhone: new Map() };
  cases.forEach((card) => remember(index, card));
  const hidden = new Set();

  const attach = (lead, caseCard, how) => {
    if (!caseCard || lead.isTest || caseCard.isTest) return false;
    if (hidden.has(lead.id)) return false;
    caseCard.linked.push(String(lead.id).replace(/^lead:/, ''));
    caseCard.history.push({ source: 'link', stage: caseCard.stage, note: `Lead linked by ${how}` });
    if (!caseCard.email && lead.email) caseCard.email = lead.email;
    if (!caseCard.phone && lead.phone) caseCard.phone = lead.phone;
    hidden.add(lead.id);
    return true;
  };

  for (const link of storedLinks || []) {
    const lead = leads.find((card) => card.id === `lead:${link.lead_id}`);
    const caseCard = index.byRef.get(String(link.case_ref || '').toUpperCase());
    if (lead && caseCard) attach(lead, caseCard, link.match_on || 'saved link');
  }

  for (const lead of leads) {
    if (hidden.has(lead.id) || lead.isTest) continue;
    const email = emailKey(lead.email);
    const phone = phoneKey(lead.phone);
    const byEmail = email ? (index.byEmail.get(email) || []).filter((card) => !card.isTest) : [];
    if (byEmail.length === 1) {
      attach(lead, byEmail[0], 'email');
      continue;
    }
    if (byEmail.length > 1) {
      lead.flags.push('Possible case match — not linked');
      continue;
    }
    const byPhone = phone ? (index.byPhone.get(phone) || []).filter((card) => !card.isTest) : [];
    const phoneOk = byPhone.filter((card) => {
      const caseEmail = emailKey(card.email);
      return !email || !caseEmail || caseEmail === email;
    });
    if (phoneOk.length === 1) attach(lead, phoneOk[0], 'phone');
    else if (phoneOk.length > 1) lead.flags.push('Possible case match — not linked');
  }

  return cases.concat(leads.filter((card) => !hidden.has(card.id)));
}

export function applyPlacements(cards, placements) {
  const byKey = new Map((placements || []).filter((row) => row && row.card_key).map((row) => [row.card_key, row]));
  return cards.map((card) => {
    const placement = byKey.get(card.id);
    if (!placement || !stageKnown(placement.stage)) return card;
    const history = (card.history || []).slice();
    const saved = canonicalStage(placement.stage);
    if (placement.manual === true) {
      history.push({
        source: 'board',
        stage: saved,
        note: `${placement.updated_by || 'Staff'} moved the card by hand${placement.updated_at ? ' at ' + placement.updated_at : ''}.`,
      });
      return {
        ...card,
        stage: saved,
        owner: placement.owner || card.owner,
        manual: true,
        history,
        feeAssumed: assumedFee(card.loan, saved),
      };
    }
    const stage = furtherStage(card.stage, saved);
    if (stage !== card.stage) {
      history.push({ source: 'board', stage, note: 'Saved stage from the board.' });
    }
    return { ...card, stage, history, feeAssumed: assumedFee(card.loan, stage) };
  });
}

export function attachBoardHistory(cards, rows) {
  const extra = new Map();
  for (const row of rows || []) {
    if (!row || !row.card_key) continue;
    const list = extra.get(row.card_key) || [];
    list.push(row);
    extra.set(row.card_key, list);
  }
  return cards.map((card) => {
    const mine = (extra.get(card.id) || []).slice().sort((a, b) => String(a.moved_at || '').localeCompare(String(b.moved_at || '')));
    if (!mine.length) return card;
    const history = (card.history || []).slice();
    for (const row of mine) {
      history.push({
        source: row.source || 'stage_history',
        stage: row.to_stage,
        note: `${row.moved_by || 'Staff'} · ${row.from_stage || '—'} -> ${row.to_stage || '—'}${row.note ? '. ' + row.note : ''}`,
      });
    }
    return { ...card, history };
  });
}

export function composeLiveBoard({ leads, cases, placements, history, links, now, days }) {
  const leadCards = selectLeads(leads || [], now, days);
  const caseCards = (cases || []).map(cardFromRegister).filter(Boolean);
  const linked = linkLeadsToCases(leadCards, caseCards, links || []);
  const placed = applyPlacements(linked, placements || []);
  return attachBoardHistory(placed, history || []);
}

const MAIN_FIELDS = [
  ['name', 'Name', ['full_name', 'name']],
  ['mobile', 'Mobile', ['phone', 'mobile']],
  ['email', 'Email', ['email']],
  ['postcode', 'Postcode', ['postcode', 'security_postcode', 'property_postcode']],
  ['property_value', 'Property value', ['property_value', 'propertyValue']],
  ['amount', 'Amount needed', ['loan_amount', 'amount_needed', 'loan_amount_band', 'amount']],
  ['purpose', 'Purpose', ['purpose', 'loan_purpose']],
  ['when', 'When', ['funds_timescale', 'when', 'timeframe']],
];

const OPEN_FIELDS = [
  ['dob', 'Date of birth', ['date_of_birth', 'applicant_dob', 'dob', 'borrower_dob']],
  ['exit', 'Exit plan', ['exit_strategy', 'exit_plan', 'exit']],
  ['credit', 'Credit', ['credit_profile', 'credit']],
  ['passport', 'Passport photo', ['passport_photo', 'passport', 'id_document']],
];

function pickValue(sources, keys) {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of keys) {
      const value = source[key];
      if (value === 0 || value === false) continue;
      if (value != null && String(value).trim()) return String(value).replace(/\s+/g, ' ').trim().slice(0, 180);
    }
  }
  return '';
}

export function factFindView(record = {}) {
  const answers = record.raw_answers && typeof record.raw_answers === 'object' ? record.raw_answers : {};
  const nested = record.answers && typeof record.answers === 'object' ? record.answers : {};
  const sources = [record, answers, nested];
  const fields = (spec) => spec.map(([key, label, keys]) => {
    let value = pickValue(sources, keys);
    if (key === 'name' && !value) {
      value = [pickValue(sources, ['first_name']), pickValue(sources, ['last_name'])].filter(Boolean).join(' ');
    }
    return { key, label, value, filled: !!value };
  });
  const reference = String(record.reference || answers._factfind_reference || record.caseRef || record.case_ref || '').slice(0, 80);
  return {
    reference,
    name: pickValue(sources, ['full_name', 'name', 'case_label']) || 'This case',
    isTest: !!(record.isTest || record.is_test || isTestLead(record)),
    main: fields(MAIN_FIELDS),
    open: fields(OPEN_FIELDS),
  };
}
