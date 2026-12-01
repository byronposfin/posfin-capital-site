// Transport-agnostic fact-find conversation. No network, no WhatsApp, no menu.
// Answers land on the same field names as the web fact find. Passport is asked
// before any portal wording, and a portal URL is never invented here.
import { money } from '../ff-finance.js';
import { ukMobileError, normaliseUkMobile } from '../ff-uk.js';
import { isRegulatedEnquiry } from '../ff-choices.js';
import { O } from '../ff-schema.js';
import { BROKER_LINE, FACTFIND_LINE, FIRM_LINE, OFFICE_DISPLAY, PORTAL_HOLD, WARNING_LINE } from './copy.js';
import { nameSlug } from './links.js';
import { POSFIN_PHONE_DISPLAY, POSFIN_PHONE_TEL } from '../contact.js';

const POSTCODE = /\b([A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2})\b/;
const EMAIL = /\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i;
const GREETING = /^(?:hi|hello|hey|hiya|good\s+(?:morning|afternoon|evening)|yo)[.!?\s]*$/i;

export const LINK_FIELDS = [
  { key: 'applicant_dob', label: 'Date of birth', type: 'date' },
  { key: 'ownership', label: 'How is the property owned?', options: O.ownership },
  { key: 'asset_type', label: 'Property type', options: ['Residential', 'HMO', 'Mixed-Use', 'General Commercial', 'Office'] },
  { key: 'bedrooms', label: 'Bedrooms', options: O.bedrooms },
  { key: 'exit_plan', label: 'How will this be repaid?', options: O.exit_plan },
  { key: 'credit_profile', label: 'Credit, in your own words', options: O.credit_profile },
  { key: 'legal_buffer', label: 'Legal allowance to hold back', options: O.legal_buffer },
  { key: 'contingency_buffer', label: 'Contingency to hold back', options: O.contingency_buffer },
  { key: 'panel_solicitor_opt_in', label: 'Solicitor', options: O.panel_solicitor_opt_in },
];

const PURPOSE_MAP = [
  [/auction/i, 'Auction purchase'],
  [/chain/i, 'Chain break'],
  [/refurb|works|renovat/i, 'Refurbishment / works only'],
  [/develop(?:ment)?\s+exit|exit finance/i, 'Development exit'],
  [/develop|build cost/i, 'Development finance / build costs'],
  [/hmrc|tax/i, 'HMRC / tax pressure'],
  [/working capital|business cash/i, 'Business / working capital'],
  [/refinanc|remortgage|repay the (?:current|existing)/i, 'Refinance / repay existing lender'],
  [/purchas|buy a|buying/i, 'Property purchase'],
  [/not sure|unsure|don'?t know/i, 'Other / not sure'],
];

const TIMESCALE_MAP = [
  [/as soon|asap|urgent|straight away|today|now/i, 'As soon as possible'],
  [/2\s*weeks|two weeks|fortnight/i, 'Within 2 weeks'],
  [/a month|within a month|30 days|four weeks/i, 'Within a month'],
  [/flex|no rush|no hurry|whenever/i, 'Flexible — no immediate pressure'],
];

function clean(value, max = 160) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function formatPostcode(value) {
  const compact = String(value || '').toUpperCase().replace(/\s/g, '');
  if (compact.length < 5) return '';
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

function firstMoney(text) {
  const source = String(text || '');
  const suffixed = source.match(/(?:£\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*([kKmM])\b/);
  if (suffixed) return money(suffixed[0]);
  const plain = source.match(/£\s*(\d{1,3}(?:,\d{3})+|\d+)|\b(\d{4,9})\b/);
  if (!plain) return null;
  return money(plain[1] || plain[2]);
}

function matchMap(text, pairs) {
  for (const [pattern, value] of pairs) if (pattern.test(text)) return value;
  return '';
}

function yesNo(text) {
  const s = clean(text, 160).toLowerCase();
  if (/\b(no|nope|nah|not my home|isn'?t|is not|don'?t live)\b/.test(s) && !/\b(yes|yeah|yep)\b/.test(s)) return 'No';
  if (/^(yes|yeah|yep|y|ok|okay)\b/.test(s) || /\bit is\b|\bmy home\b|\bi live there\b|\bi do\b/.test(s)) return 'Yes';
  return '';
}

export function blankState() {
  return {
    answers: {},
    inboundCount: 0,
    passport: 'pending',
    disclosureShown: false,
    callOffered: false,
    callAccepted: false,
    callTasked: false,
    hotAlerted: false,
    demoSent: false,
    linkSent: false,
    slug: '',
    homeWarned: false,
  };
}

export function regulatedAnswers(answers) {
  const home = answers && answers.home_same_as_security === 'Yes';
  return isRegulatedEnquiry({ ...(answers || {}), home_equals_security: home ? 'Yes' : answers && answers.home_equals_security });
}

export function outstanding(answers) {
  const source = answers || {};
  return LINK_FIELDS.filter((field) => source[field.key] == null || String(source[field.key]).trim() === '').map((field) => field.key);
}

function captured(answers, key) {
  const value = answers[key];
  return value != null && String(value).trim() !== '';
}

function applyHarvest(answers, text) {
  const next = { ...answers };
  const email = EMAIL.exec(text);
  if (email && !captured(next, 'email')) next.email = email[1].toLowerCase();
  const phoneMatch = text.match(/(?:\+44\s?7\d{3}|\(?07\d{3}\)?)\s?\d{3}\s?\d{3}/);
  if (phoneMatch && !captured(next, 'phone') && !ukMobileError(phoneMatch[0])) next.phone = normaliseUkMobile(phoneMatch[0]);
  const postcode = POSTCODE.exec(text);
  if (postcode && !captured(next, 'security_postcode')) next.security_postcode = formatPostcode(postcode[1]);
  const named = /(?:my name is|i am|i'm)\s+([A-Za-z][A-Za-z'’.-]{1,60}(?:\s+[A-Za-z][A-Za-z'’.-]{1,60}){0,3})/i.exec(text);
  if (named && !captured(next, 'full_name')) next.full_name = clean(named[1], 100);
  const purpose = matchMap(text, PURPOSE_MAP);
  if (purpose && !captured(next, 'purpose')) next.purpose = purpose;
  const timescale = matchMap(text, TIMESCALE_MAP);
  if (timescale && !captured(next, 'timescale')) next.timescale = timescale;
  return next;
}

function takeName(text) {
  const named = /(?:my name is|i am|i'm)\s+([A-Za-z][A-Za-z'’.-]{1,60}(?:\s+[A-Za-z][A-Za-z'’.-]{1,60}){0,3})/i.exec(text);
  const raw = clean(named ? named[1] : text, 100);
  if (!raw || GREETING.test(raw) || raw.length < 3) return '';
  if (!/^[A-Za-z][A-Za-z'’.-]+(?:\s+[A-Za-z][A-Za-z'’.-]+){0,4}$/.test(raw)) return '';
  if (/^(call|yes|no|passport|stop)$/i.test(raw)) return '';
  return raw;
}

function takePurpose(text) {
  return matchMap(text, PURPOSE_MAP) || (/\bother\b/i.test(text) ? 'Other / not sure' : '');
}

function mortgageFrom(text) {
  const s = String(text || '');
  const amount = firstMoney(s);
  if (/no mortgage|mortgage[- ]free|owned outright|nothing owed/i.test(s)) {
    return { first_charge_status: 'No mortgage', first_charge_balance: 0, arrears: 'No' };
  }
  let status = '';
  if (/repossess|receiver|enforcement|warrant/i.test(s)) status = 'Enforcement, receivers or repossession action';
  else if (/arrears|behind/i.test(s)) status = 'In arrears';
  else if (/up to date|current|payments are fine/i.test(s)) status = 'Up to date';
  else if (/^yes\b/i.test(clean(s, 40)) && amount != null) status = 'Up to date';
  if (!status && amount == null) return {};
  const patch = {};
  if (status) patch.first_charge_status = status;
  if (amount != null) patch.first_charge_balance = amount;
  if (status === 'In arrears') patch.arrears = 'Yes';
  if (status === 'Up to date' || status === 'No mortgage') patch.arrears = 'No';
  return patch;
}

function passportFrom(text, media) {
  if (media === 'image' || media === 'document') return 'received';
  if (/no passport|don'?t have (?:a |my )?passport|haven'?t got (?:a |my )?passport|lost my passport/i.test(text)) return 'declined';
  if (/later|not (?:now|yet)|send (?:it )?tomorrow/i.test(text)) return 'later';
  if (/sent|attached|here(?:'s| is) my passport|photo of my passport/i.test(text)) return 'received';
  return '';
}

function nextPrompt(state) {
  const a = state.answers;
  if (!captured(a, 'full_name')) return { id: 'full_name', text: 'What is your full name?' };
  if (!captured(a, 'phone') && !captured(a, 'email')) return { id: 'contact', text: 'What is the best mobile number and email address for you?' };
  if (!captured(a, 'phone')) return { id: 'phone', text: 'What mobile number should we use?' };
  if (!captured(a, 'email')) return { id: 'email', text: 'What email address should we use?' };
  if (!captured(a, 'security_postcode') && !captured(a, 'property_value')) return { id: 'property', text: 'What is the property postcode, and roughly what is it worth? An estimate is fine.' };
  if (!captured(a, 'security_postcode')) return { id: 'postcode', text: 'What is the property postcode?' };
  if (!captured(a, 'property_value')) return { id: 'value', text: 'Roughly what is the property worth? An estimate is fine.' };
  if (!captured(a, 'loan_amount') && !captured(a, 'purpose')) return { id: 'loan', text: 'How much do you need, and what is it for? For example a purchase, a refinance, or works.' };
  if (!captured(a, 'loan_amount')) return { id: 'amount', text: 'How much do you need?' };
  if (!captured(a, 'purpose')) return { id: 'purpose', text: 'What is the money for? For example a purchase, a refinance, or works.' };
  if (!captured(a, 'timescale')) return { id: 'timescale', text: 'When do you need the funds? As soon as possible, within 2 weeks, within a month, or flexible?' };
  if (!captured(a, 'first_charge_status') && a.first_charge_balance == null) return { id: 'mortgage', text: 'Is there a mortgage on the property? If there is, roughly what is left to pay, and are the payments up to date?' };
  if (!captured(a, 'home_same_as_security')) return { id: 'home', text: 'Is this property your home?' };
  if (a.contact_consent !== true && a.contact_consent !== false) return { id: 'consent', text: 'May Posfin Capital Limited contact you about this enquiry by phone, WhatsApp and email? Please reply yes or no.' };
  if (state.passport === 'pending' || state.passport === 'asked') return { id: 'passport', text: 'Before your Posfin portal can open we need your passport. Please send a photo of the photo page.' };
  return null;
}

function answerStep(state, text, media) {
  const prompt = nextPrompt(state);
  if (!prompt) return state;
  const answers = { ...state.answers };
  if (prompt.id === 'full_name') {
    const name = takeName(text);
    if (name) answers.full_name = name;
  } else if (prompt.id === 'property' || prompt.id === 'value') {
    const amount = firstMoney(text);
    if (amount != null && !captured(answers, 'property_value')) answers.property_value = amount;
  } else if (prompt.id === 'loan' || prompt.id === 'amount') {
    const amount = firstMoney(text);
    if (amount != null && !captured(answers, 'loan_amount')) answers.loan_amount = amount;
    const purpose = takePurpose(text);
    if (purpose && !captured(answers, 'purpose')) answers.purpose = purpose;
  } else if (prompt.id === 'purpose') {
    const purpose = takePurpose(text);
    if (purpose) answers.purpose = purpose;
  } else if (prompt.id === 'timescale') {
    const timescale = matchMap(text, TIMESCALE_MAP);
    if (timescale) answers.timescale = timescale;
  } else if (prompt.id === 'mortgage') {
    Object.assign(answers, mortgageFrom(text));
  } else if (prompt.id === 'home') {
    const home = yesNo(text);
    if (home) answers.home_same_as_security = home;
  } else if (prompt.id === 'consent') {
    const consent = yesNo(text);
    if (consent === 'Yes') answers.contact_consent = true;
    if (consent === 'No') answers.contact_consent = false;
  }
  let passport = state.passport;
  if (prompt.id === 'passport') {
    const got = passportFrom(text, media);
    passport = got || 'asked';
  }
  return { ...state, answers, passport };
}

function callLine() {
  return `I can give you a call now. Tap ${POSFIN_PHONE_DISPLAY} (${POSFIN_PHONE_TEL}), or reply CALL and I will ask Byron or Chris to ring you. Byron's office line is ${OFFICE_DISPLAY}.`;
}

export function suggestedText(replies) {
  return (replies || []).filter(Boolean).join('\n\n').slice(0, 4000);
}

export function receive(prev, input = {}, ctx = {}) {
  const prior = prev && typeof prev === 'object' ? prev : blankState();
  let state = {
    ...blankState(),
    ...prior,
    answers: { ...(prior.answers || {}) },
    inboundCount: (prior.inboundCount || 0) + 1,
  };
  const text = clean(input.text, 2000);
  const media = input.media || '';
  if (/\bcall\b/i.test(text) && !/^(?:may|can) posfin/i.test(text)) state.callAccepted = true;
  state.answers = applyHarvest(state.answers, text);
  state = answerStep(state, text, media);
  if (state.passport === 'pending' && nextPrompt(state)?.id === 'passport') state.passport = 'asked';

  const replies = [];
  if (!state.disclosureShown) {
    replies.push(`Hello, I'm Lizzy at ${FIRM_LINE}. I'll ask a few questions, one or two at a time, and keep a note of your answers.\n\n${WARNING_LINE}\n\n${BROKER_LINE} ${FACTFIND_LINE}`);
    state.disclosureShown = true;
  }
  const prompt = nextPrompt(state);
  if (prompt) replies.push(prompt.text);
  else {
    const left = outstanding(state.answers);
    const tail = left.length ? `A few smaller questions are still open (${left.length}). You can answer them any time on your private link.` : 'I have the main points. A broker will look at them with you.';
    replies.push(`${tail} ${FACTFIND_LINE}`);
  }
  if (state.answers.home_same_as_security === 'Yes' && !state.homeWarned) {
    replies.push(WARNING_LINE);
    state.homeWarned = true;
  }
  if (state.passport === 'received') replies.push(`Thank you, I have the passport photo. ${PORTAL_HOLD}`);
  if (state.passport === 'declined' || state.passport === 'later') replies.push(`That's fine. ${PORTAL_HOLD}`);
  if (!state.demoSent && ctx.demoUrl && captured(state.answers, 'full_name')) {
    replies.push(`Here is a short look at the fact find we are filling in, and what is still open: ${ctx.demoUrl}`);
    state.demoSent = true;
  }
  if (!state.linkSent && captured(state.answers, 'full_name') && typeof ctx.linkFor === 'function') {
    const url = ctx.linkFor(state.answers.full_name);
    if (url) {
      replies.push(`Your private fact-find link, if you want to fill the smaller questions yourself: ${url}`);
      state.linkSent = true;
      state.slug = nameSlug(state.answers.full_name);
    }
  }
  if (state.callAccepted) {
    replies.push(`I'll pass that on. You can also tap ${POSFIN_PHONE_DISPLAY} now. Byron or Chris can call any time. Office line ${OFFICE_DISPLAY}.`);
    state.callOffered = true;
  } else if (!state.callOffered && captured(state.answers, 'full_name') && (captured(state.answers, 'property_value') || captured(state.answers, 'loan_amount'))) {
    replies.push(callLine());
    state.callOffered = true;
  }
  return { state, replies };
}

export function staffAssist(prev, input, ctx) {
  const result = receive(prev, input, ctx);
  return { ...result, suggested: suggestedText(result.replies), delivery: 'staff', sent: false };
}
