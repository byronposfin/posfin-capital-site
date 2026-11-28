// Retries a property enrichment that the address-save request could not finish.
// Vercel cron calls this with CRON_SECRET. The body never includes a valuation or a PDF link.
import crypto from 'node:crypto';
import { drainPropertyEnrichment, runPropertyEnrichmentJob } from '../lib/property-enrichment-job.js';

export const maxDuration = 60;

function authorised(req) {
  const expected = String(process.env.CRON_SECRET || process.env.FF_ALERT_WORKER_SECRET || '');
  const actual = String(req.headers?.authorization || '').replace(/^Bearer /, '');
  if (!expected || expected.length < 32) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const reply = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
  if (!['GET', 'POST'].includes(req.method)) return reply(405, { ok: false });
  if (!authorised(req)) return reply(401, { ok: false });
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    if (body.resumeHash || body.leadId) {
      const result = await runPropertyEnrichmentJob({
        resumeHash: body.resumeHash,
        leadId: body.leadId,
        extras: body.extras,
        env: process.env,
      });
      return reply(200, {
        ok: result.ok !== false,
        status: result.status || result.skipped || result.error || null,
        lor_version: result.lor?.version_no || null,
        lor_created: result.lor?.created === true,
      });
    }
    const drained = await drainPropertyEnrichment({ env: process.env });
    return reply(drained.ok ? 200 : 503, { ok: drained.ok === true, ran: drained.ran || 0 });
  } catch {
    return reply(500, { ok: false });
  }
}
