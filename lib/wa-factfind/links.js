import crypto from 'node:crypto';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function nameSlug(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'lead';
  const slug = first.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 24);
  return slug || 'lead';
}

export function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function tokenOk(token) {
  return TOKEN.test(String(token || ''));
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function factfindPath(slug, token) {
  return `/f/${nameSlug(slug)}/${token}`;
}

export function factfindUrl(origin, slug, token) {
  const base = String(origin || 'https://posfincapital.com').replace(/\/+$/, '');
  return `${base}${factfindPath(slug, token)}`;
}

export function linkMatches(session, slug, token) {
  if (!session || !tokenOk(token)) return false;
  const hash = hashToken(token);
  if (hash.length !== String(session.tokenHash || '').length) return false;
  const left = Buffer.from(hash);
  const right = Buffer.from(String(session.tokenHash || ''));
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false;
  return nameSlug(slug) === String(session.slug || '');
}
