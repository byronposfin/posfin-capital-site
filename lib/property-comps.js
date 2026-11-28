// Sold comparables and an AVM hook for one security address.
// Sold prices come from HM Land Registry Price Paid (SPARQL). Floor area is joined
// from EPC certificates. Zoopla and Rightmove are search links only.
import { propertyDataKey } from './propertydata-env.js';
import { formatPounds } from './el-lor-check.js';
import {
  addressKey,
  certificateProfile,
  lookupEpc,
  matchCertificate,
  normaliseAddress,
  normalisePostcode,
  readEpcCertificate,
  searchEpcPostcode,
} from './ff-epc.js';

const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const SPARQL = 'https://landregistry.data.gov.uk/landregistry/query';
const SQFT_PER_M2 = 10.76391041671;
const MILES_LIMIT = 0.5;
const WINDOW_YEARS = 5;
const STREET = /\b([A-Z0-9']+(?: [A-Z0-9']+){0,4} (?:ROAD|STREET|LANE|AVENUE|DRIVE|CLOSE|CRESCENT|GROVE|WAY|PLACE|TERRACE|GARDENS|SQUARE|HILL|ROW|MEWS|COURT|PARK|RISE|WALK|GATE|END|VIEW))\b/;

export const PORTAL_GAP = 'Zoopla and Rightmove are stored as search links only. Automatic sold descriptions need a licensed feed such as PropertyData sold or listing endpoints, or the Zoopla partner API.';

export function formatPostcode(value) {
  const code = normalisePostcode(value);
  if (!POSTCODE.test(code)) return '';
  return `${code.slice(0, -3)} ${code.slice(-3)}`;
}

export function streetName(address) {
  const text = normaliseAddress(address);
  const match = text.match(STREET);
  return match ? match[1] : '';
}

function numberOrNull(value) {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function bedroomsFrom(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return null;
  if (text === 'studio') return 0;
  const match = text.match(/\d+/);
  if (!match) return null;
  const n = Number(match[0]);
  return n >= 0 && n <= 20 ? n : null;
}

export function sqftFrom(value, unit) {
  const n = numberOrNull(value);
  if (n == null || n <= 0 || n > 100000) return null;
  const label = String(unit || '').trim().toLowerCase();
  if (label === 'm2' || label === 'sqm' || label === 'sq m' || label === 'square metres' || label === 'square meters') {
    return Math.round(n * SQFT_PER_M2);
  }
  return Math.round(n);
}

export function m2ToSqft(value) {
  const n = numberOrNull(value);
  if (n == null || n <= 0) return null;
  return Math.round(n * SQFT_PER_M2);
}

export function floorAreaFlag(date) {
  const lodged = String(date || '').trim();
  return `EPC floor area, may be outdated (lodged ${lodged || 'date unknown'})`;
}

export function subjectFloorArea(answers = {}) {
  const entered = sqftFrom(answers.square_footage, answers.floor_area_unit_entered);
  if (entered) {
    return { floor_area_sqft: entered, floor_area_source: 'borrower', floor_area_flag: null };
  }
  const fromEpc = m2ToSqft(answers.epc_floor_area_m2);
  if (fromEpc) {
    return {
      floor_area_sqft: fromEpc,
      floor_area_source: 'epc',
      floor_area_flag: floorAreaFlag(answers.epc_registration_date),
      epc_registration_date: answers.epc_registration_date || null,
    };
  }
  return { floor_area_sqft: null, floor_area_source: null, floor_area_flag: null };
}

export function mapConstructionAge(band) {
  const text = String(band || '').toLowerCase();
  if (!text) return null;
  if (/before 1900|pre[- ]?1914|before 1919/.test(text)) return 'pre_1914';
  const years = [...text.matchAll(/\d{4}/g)].map((item) => Number(item[0]));
  if (!years.length) return null;
  const start = Math.min(...years);
  const end = Math.max(...years);
  if (end < 1914) return 'pre_1914';
  if (start >= 2000) return '2000_onwards';
  if (start >= 1914) return '1914_2000';
  return null;
}

function propertyDataType(subject) {
  const residential = String(subject.residential_type || '').toLowerCase();
  const built = String(subject.built_form || '').toLowerCase();
  if (/flat|maisonette/.test(residential) || /flat|maisonette/.test(built)) return 'flat';
  if (/detached/.test(built) && !/semi/.test(built)) return 'detached_house';
  if (/semi/.test(built)) return 'semi-detached_house';
  if (/terrace/.test(built)) return 'terraced_house';
  if (/house|bungalow/.test(residential)) return null;
  return null;
}

function mapOutdoor(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return null;
  if (text === 'no' || text === 'none' || text === 'false') return 'none';
  if (text === 'yes' || text === 'garden' || text === 'true') return 'garden';
  return null;
}

function mapParking(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return null;
  if (text === 'no' || text === 'none' || text === 'false') return 0;
  if (text === 'yes' || text === 'true') return 1;
  const n = numberOrNull(text);
  if (n == null || n < 0) return null;
  return Math.min(3, Math.round(n));
}

export function valuationSaleParams(subject) {
  const missing = [];
  const params = { postcode: normalisePostcode(subject.postcode) };
  const type = propertyDataType(subject);
  if (!type) missing.push('property_type');
  else params.property_type = type;
  const built = mapConstructionAge(subject.construction_age_band);
  if (!built) missing.push('construction_date');
  else params.construction_date = built;
  if (!(subject.floor_area_sqft >= 300)) missing.push('internal_area');
  else params.internal_area = String(Math.round(subject.floor_area_sqft));
  if (subject.bedrooms == null || subject.bedrooms > 5) missing.push('bedrooms');
  else params.bedrooms = String(subject.bedrooms);
  if (subject.bathrooms == null || subject.bathrooms > 5) missing.push('bathrooms');
  else params.bathrooms = String(subject.bathrooms);
  missing.push('finish_quality');
  const outdoor = mapOutdoor(subject.garden);
  if (!outdoor) missing.push('outdoor_space');
  else params.outdoor_space = outdoor;
  const parking = mapParking(subject.parking);
  if (parking == null) missing.push('off_street_parking');
  else params.off_street_parking = String(parking);
  return { params, missing };
}

export const avmProviders = [
  {
    id: 'propertydata',
    endpoint: 'valuation-sale',
    configured(env = process.env) {
      return Boolean(propertyDataKey('PROPERTYDATA_API_KEY', env));
    },
  },
];

function redact(value) {
  return String(value || '').replace(/key=[^&\s]+/gi, 'key=redacted').replace(/\s+/g, ' ').trim().slice(0, 180);
}

export async function callPropertyDataAvm({ apiKey, subject, fetcher = fetch } = {}) {
  if (!apiKey) {
    return { status: 'not_configured', provider: null, endpoint: null, kind: 'indicative', missing_inputs: [] };
  }
  const { params, missing } = valuationSaleParams(subject);
  const url = new URL('https://api.propertydata.co.uk/valuation-sale');
  url.searchParams.set('key', apiKey);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  try {
    const response = await fetcher(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    const estimate = numberOrNull(body?.result?.estimate ?? body?.estimate);
    if (response.ok && String(body?.status || '').toLowerCase() === 'success' && estimate) {
      const margin = numberOrNull(body?.result?.margin);
      return {
        status: 'ok',
        provider: 'propertydata',
        endpoint: 'valuation-sale',
        kind: 'provider',
        label: 'PropertyData valuation-sale',
        estimate: Math.round(estimate),
        low: margin != null ? Math.round(estimate - Math.abs(margin)) : null,
        high: margin != null ? Math.round(estimate + Math.abs(margin)) : null,
        missing_inputs: missing,
      };
    }
    return {
      status: 'error',
      provider: 'propertydata',
      endpoint: 'valuation-sale',
      kind: 'indicative',
      http_status: response.status,
      provider_message: redact(body?.message || body?.error || body?.detail || ''),
      missing_inputs: missing,
    };
  } catch {
    return {
      status: 'error',
      provider: 'propertydata',
      endpoint: 'valuation-sale',
      kind: 'indicative',
      provider_message: 'unreachable',
      missing_inputs: valuationSaleParams(subject).missing,
    };
  }
}

export function composeAvm(providerResult, indicative) {
  const provider = providerResult || { status: 'not_configured', missing_inputs: [] };
  if (provider.status === 'ok' && provider.estimate) {
    return {
      ...provider,
      indicative: indicative || null,
      gap: null,
    };
  }
  let gap = 'No AVM provider key is configured. The figure is an indicative estimate from the saved comparables, not an AVM.';
  if (provider.provider === 'propertydata' && provider.status === 'error') {
    gap = 'PropertyData valuation-sale is configured but did not return an estimate. The figure is indicative, not an AVM.';
    if ((provider.missing_inputs || []).includes('finish_quality')) {
      gap += ' The fact find does not collect interior finish quality, which that endpoint requires.';
    }
  }
  return {
    kind: 'indicative',
    label: 'indicative, not an AVM',
    status: provider.status || 'not_configured',
    provider: provider.provider || null,
    endpoint: provider.endpoint || null,
    estimate: indicative?.estimate ?? null,
    low: null,
    high: null,
    indicative: indicative || null,
    missing_inputs: provider.missing_inputs || [],
    provider_message: provider.provider_message || null,
    http_status: provider.http_status || null,
    gap,
  };
}

function sparqlLiteral(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function yearsAgo(now, years) {
  const date = new Date(now);
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.toISOString().slice(0, 10);
}

function binding(row, name) {
  return row?.[name]?.value ?? '';
}

export function salesFromSparql(payload, postcode) {
  const rows = payload?.results?.bindings;
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const sales = [];
  for (const row of rows) {
    const price = numberOrNull(binding(row, 'amount'));
    const date = String(binding(row, 'date') || '').slice(0, 10);
    if (!price || !date) continue;
    const sale = {
      paon: binding(row, 'paon'),
      saon: binding(row, 'saon'),
      street: binding(row, 'street'),
      town: binding(row, 'town'),
      postcode: binding(row, 'postcode') || postcode,
      sold_price: price,
      sold_date: date,
      property_type: binding(row, 'propertyType'),
      tenure: binding(row, 'estateType'),
      new_build: String(binding(row, 'newBuild')).toLowerCase() === 'true',
    };
    sale.address = [sale.saon, sale.paon, sale.street, sale.town, sale.postcode].filter(Boolean).join(', ');
    const key = [sale.postcode, sale.paon, sale.saon, sale.street, sale.sold_date, sale.sold_price].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    sales.push(sale);
  }
  return sales;
}

function salesQuery(postcode, since) {
  const literal = sparqlLiteral(postcode);
  return `PREFIX lrppi: <http://landregistry.data.gov.uk/def/ppi/>
PREFIX lrcommon: <http://landregistry.data.gov.uk/def/common/>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT ?paon ?saon ?street ?town ?postcode ?amount ?date ?propertyType ?estateType ?newBuild WHERE {
  ?addr lrcommon:postcode "${literal}" .
  ?transx lrppi:propertyAddress ?addr ;
          lrppi:pricePaid ?amount ;
          lrppi:transactionDate ?date ;
          lrppi:propertyType/skos:prefLabel ?propertyType ;
          lrppi:estateType/skos:prefLabel ?estateType ;
          lrppi:newBuild ?newBuild .
  OPTIONAL { ?addr lrcommon:paon ?paon }
  OPTIONAL { ?addr lrcommon:saon ?saon }
  OPTIONAL { ?addr lrcommon:street ?street }
  OPTIONAL { ?addr lrcommon:town ?town }
  ?addr lrcommon:postcode ?postcode .
  FILTER (?date >= "${since}"^^xsd:date)
} LIMIT 80`;
}

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

export async function fetchSoldPrices({ postcode, now = Date.now(), fetcher = fetch } = {}) {
  const formatted = formatPostcode(postcode);
  if (!formatted) return [];
  const response = await fetcher(SPARQL, {
    method: 'POST',
    headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/sparql-query' },
    body: salesQuery(formatted, yearsAgo(now, WINDOW_YEARS)),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return [];
  return salesFromSparql(await readJson(response), formatted);
}

export function milesBetween(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const radius = 3958.7613;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLon = (b.lng - a.lng) * Math.PI / 180;
  const lat1 = a.lat * Math.PI / 180;
  const lat2 = b.lat * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function fetchNearbyPostcodes({ postcode, fetcher = fetch } = {}) {
  const code = normalisePostcode(postcode);
  if (!POSTCODE.test(code)) return [];
  const url = new URL(`https://api.postcodes.io/postcodes/${code}/nearest`);
  url.searchParams.set('radius', String(Math.round(MILES_LIMIT * 1609.344)));
  url.searchParams.set('limit', '12');
  const response = await fetcher(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) return [];
  const body = await readJson(response);
  const rows = Array.isArray(body?.result) ? body.result : [];
  return rows.map((row) => ({
    postcode: formatPostcode(row.postcode),
    lat: numberOrNull(row.latitude),
    lng: numberOrNull(row.longitude),
    distance_miles: numberOrNull(row.distance) != null ? numberOrNull(row.distance) / 1609.344 : null,
  })).filter((row) => row.postcode);
}

function subjectGroup(subject) {
  const residential = String(subject.residential_type || '').toLowerCase();
  const asset = String(subject.asset_type || subject.property_type || '').toLowerCase();
  const built = String(subject.built_form || '').toLowerCase();
  if (/flat|maisonette/.test(residential) || /flat|maisonette/.test(built)) return 'flat';
  if (/house|bungalow/.test(residential) || /detached|terrace/.test(built)) return 'house';
  if (/flat|hmo|pbsa/.test(asset)) return 'flat';
  return 'unknown';
}

function lrGroup(type) {
  const text = String(type || '').toLowerCase();
  if (text.includes('flat')) return 'flat';
  if (text.includes('detached') || text.includes('terrace')) return 'house';
  return 'unknown';
}

function formatDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value || '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(match[3])} ${months[Number(match[2]) - 1]} ${match[1]}`;
}

function describe(comp) {
  const kind = [comp.property_type, comp.tenure].filter(Boolean).join(' ');
  const bits = [];
  if (kind) bits.push(kind);
  if (comp.new_build) bits.push('new build');
  bits.push(`sold ${formatDate(comp.sold_date)} for ${formatPounds(comp.sold_price)}`);
  if (comp.floor_area_sqft) bits.push(`${Math.round(comp.floor_area_sqft)} sq ft`);
  if (comp.distance_basis === 'same postcode') bits.push('same postcode');
  else if (comp.distance_miles != null) bits.push(`${comp.distance_miles.toFixed(2)} miles`);
  return bits.join(', ');
}

export function rankComparables(sales, subject, { limit = 10 } = {}) {
  const group = subjectGroup(subject);
  const street = streetName(subject.address);
  const subjectSqft = subject.floor_area_sqft;
  const ranked = [];
  for (const sale of sales || []) {
    const saleGroup = lrGroup(sale.property_type);
    if (group !== 'unknown' && saleGroup !== 'unknown' && group !== saleGroup) continue;
    const area = numberOrNull(sale.floor_area_sqft);
    if (subjectSqft && area) {
      const ratio = area / subjectSqft;
      if (ratio < 0.8 || ratio > 1.2) continue;
    }
    const saleStreet = streetName(sale.address || sale.street);
    const sameStreet = Boolean(street && saleStreet === street);
    if (sale.distance_miles != null && sale.distance_miles > MILES_LIMIT && !sameStreet && !sale.same_postcode) continue;
    if (sale.distance_miles == null && !sale.same_postcode && !sameStreet) continue;
    let score = 0;
    if (group !== 'unknown' && saleGroup === group) score += 40;
    if (sameStreet) score += 30;
    const bedrooms = subject.bedrooms;
    if (bedrooms != null && sale.habitable_rooms != null && sale.habitable_rooms >= bedrooms && sale.habitable_rooms <= bedrooms + 4) score += 25;
    else if (bedrooms != null && sale.bedrooms != null && sale.bedrooms === bedrooms) score += 25;
    if (subject.bathrooms != null && sale.bathrooms != null && sale.bathrooms === subject.bathrooms) score += 10;
    if (subjectSqft && area) score += 25;
    if (sale.same_postcode) score += 8;
    if (sale.distance_miles != null) score -= sale.distance_miles * 8;
    const pricePerSqft = area ? Math.round((sale.sold_price / area) * 100) / 100 : null;
    const comp = {
      address: sale.address,
      sold_price: sale.sold_price,
      sold_date: sale.sold_date,
      property_type: sale.property_type || null,
      tenure: sale.tenure || null,
      new_build: sale.new_build === true,
      floor_area_sqft: area,
      floor_area_m2: area ? Math.round((area / SQFT_PER_M2) * 10) / 10 : null,
      habitable_rooms: sale.habitable_rooms ?? null,
      bedrooms: sale.bedrooms ?? null,
      bathrooms: sale.bathrooms ?? null,
      source: sale.epc_certificate ? 'HM Land Registry Price Paid; EPC' : 'HM Land Registry Price Paid',
      price_per_sqft: pricePerSqft,
      distance_miles: sale.distance_miles == null ? null : Math.round(sale.distance_miles * 100) / 100,
      distance_basis: sale.distance_basis || (sale.same_postcode ? 'same postcode' : 'postcode centroid'),
      epc_lodged: sale.epc_lodged || null,
      match_score: Math.round(score * 10) / 10,
    };
    comp.description = describe(comp);
    ranked.push(comp);
  }
  ranked.sort((a, b) => b.match_score - a.match_score || (a.distance_miles ?? 99) - (b.distance_miles ?? 99) || String(b.sold_date).localeCompare(String(a.sold_date)));
  return ranked.slice(0, limit);
}

export function median(values) {
  const sorted = [...values].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function indicativeFromComps(comps, subjectSqft) {
  const rates = (comps || []).map((comp) => comp.price_per_sqft).filter((rate) => rate > 0);
  const mid = median(rates);
  const method = 'median adjusted price per sq ft x subject sq ft';
  if (mid == null || !(subjectSqft > 0)) {
    return { label: 'indicative, not an AVM', method, price_per_sqft: mid == null ? null : Math.round(mid * 100) / 100, subject_sqft: subjectSqft || null, sample: rates.length, estimate: null };
  }
  return {
    label: 'indicative, not an AVM',
    method,
    price_per_sqft: Math.round(mid * 100) / 100,
    subject_sqft: Math.round(subjectSqft),
    sample: rates.length,
    estimate: Math.round(mid * subjectSqft),
  };
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function portalLinks({ postcode, street, town } = {}) {
  const formatted = formatPostcode(postcode);
  const hyphen = formatted.toLowerCase().replace(/\s+/g, '-');
  const streetSlug = slug([street, town, formatted].filter(Boolean).join(' '));
  return {
    zoopla_sold_search: hyphen ? `https://www.zoopla.co.uk/house-prices/${hyphen}/` : null,
    zoopla_street_search: streetSlug ? `https://www.zoopla.co.uk/house-prices/street/${streetSlug}/` : null,
    rightmove_sold_search: hyphen ? `https://www.rightmove.co.uk/house-prices/${hyphen}.html` : null,
    note: PORTAL_GAP,
  };
}

async function attachEpc(sales, { apiKey, fetcher }) {
  const byPostcode = new Map();
  for (const sale of sales) {
    const code = normalisePostcode(sale.postcode);
    if (!byPostcode.has(code)) byPostcode.set(code, []);
    byPostcode.get(code).push(sale);
  }
  const certificates = new Map();
  for (const [code, group] of byPostcode) {
    const search = await searchEpcPostcode({ postcode: code, apiKey, fetcher });
    if (search.status !== 'ok') continue;
    for (const sale of group) {
      const match = matchCertificate(sale.address, search.rows);
      if (!match?.certificateNumber || certificates.has(match.certificateNumber)) {
        if (match?.certificateNumber && certificates.has(match.certificateNumber)) {
          Object.assign(sale, certificates.get(match.certificateNumber));
        }
        continue;
      }
      const profile = await readEpcCertificate({ certificateNumber: match.certificateNumber, apiKey, fetcher });
      const attached = {
        epc_certificate: match.certificateNumber,
        epc_lodged: String(match.registrationDate || '').slice(0, 10) || null,
        floor_area_sqft: m2ToSqft(profile?.floorAreaM2),
        habitable_rooms: profile?.habitableRooms ?? null,
        bedrooms: profile?.bedrooms ?? null,
        bathrooms: profile?.bathrooms ?? null,
      };
      certificates.set(match.certificateNumber, attached);
      Object.assign(sale, attached);
      if (certificates.size >= 12) return { status: search.status, certificates: certificates.size };
    }
  }
  return { status: apiKey ? 'ok' : 'not_configured', certificates: certificates.size };
}

export async function collectComparables({ subject, fetcher = fetch, epcKey = '', now = Date.now() } = {}) {
  const origin = formatPostcode(subject.postcode);
  const nearby = await fetchNearbyPostcodes({ postcode: origin, fetcher }).catch(() => []);
  const originPoint = nearby.find((row) => row.postcode === origin) || null;
  const postcodes = [origin];
  for (const row of nearby) {
    if (!row.postcode || postcodes.includes(row.postcode)) continue;
    postcodes.push(row.postcode);
    if (postcodes.length >= 8) break;
  }
  const sales = [];
  const counts = {};
  for (const code of postcodes) {
    const rows = await fetchSoldPrices({ postcode: code, now, fetcher }).catch(() => []);
    counts[code] = rows.length;
    const point = nearby.find((row) => row.postcode === code);
    for (const sale of rows) {
      const same = formatPostcode(sale.postcode) === origin || code === origin;
      sale.same_postcode = same;
      sale.distance_miles = same ? 0 : (point?.distance_miles ?? (originPoint && point ? milesBetween(originPoint, point) : null));
      sale.distance_basis = same ? 'same postcode' : 'postcode centroid';
      sales.push(sale);
    }
    const sameStreet = sales.filter((sale) => streetName(sale.address) && streetName(sale.address) === streetName(subject.address));
    if (sameStreet.length >= 10 && code === origin) break;
  }
  const epc = epcKey ? await attachEpc(sales, { apiKey: epcKey, fetcher }).catch(() => ({ status: 'unavailable', certificates: 0 })) : { status: 'not_configured', certificates: 0 };
  const comps = rankComparables(sales, subject);
  return {
    comps,
    sources: {
      land_registry: {
        endpoint: SPARQL,
        dataset: 'HM Land Registry Price Paid',
        window_years: WINDOW_YEARS,
        postcodes: counts,
        widen: 'Nearby postcodes within 0.5 miles via postcodes.io. A SPARQL postcode-sector scan does not return within the request time.',
      },
      epc: epc,
      raw_count: sales.length,
    },
  };
}

export async function lookupSubjectEpc({ subject, apiKey, fetcher, cache }) {
  if (!apiKey || subject.floor_area_source === 'borrower') return null;
  if (subject.floor_area_source === 'epc' && subject.floor_area_sqft) return null;
  const result = await lookupEpc({ postcode: subject.postcode, address: subject.address, apiKey, fetcher, cache });
  if (result.status !== 'matched' || !result.epc) return { status: result.status, epc: null };
  return { status: 'matched', epc: result.epc };
}

export { addressKey, certificateProfile, normalisePostcode };
