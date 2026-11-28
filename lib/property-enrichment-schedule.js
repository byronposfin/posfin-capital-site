// Starts enrichment after the fact-find response is sent. A missing key or a
// failed job must not change the borrower's save.

const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const EXTRAS = ['square_footage', 'floor_area_unit_entered', 'bathrooms', 'reception_rooms', 'garden', 'parking'];

export function propertyExtras(answers) {
  const out = {};
  if (!answers || typeof answers !== 'object') return out;
  for (const key of EXTRAS) {
    if (answers[key] != null && answers[key] !== '') out[key] = answers[key];
  }
  return out;
}

export function addressReady(answers) {
  const code = String(answers?.security_postcode || '').toUpperCase().replace(/\s/g, '');
  const address = String(answers?.security_address || '').trim();
  return POSTCODE.test(code) && address.length >= 5;
}

function configured(env) {
  const url = String(env.FF_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const key = String(env.FF_ALERT_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(url && key && !/^http:\/\/127\.0\.0\.1/.test(url));
}

export function schedulePropertyEnrichment(args = {}) {
  const answers = { ...(args.answers || {}), ...(args.extras || {}) };
  if (!addressReady(answers)) return;
  const env = args.env || process.env;
  if (!configured(env)) return;
  const pending = import('./property-enrichment-job.js')
    .then((mod) => mod.runPropertyEnrichmentJob({ ...args, env }))
    .catch((error) => {
      console.error('property_enrichment_background', String(error?.message || error).slice(0, 180));
    });
  import('@vercel/functions')
    .then((mod) => { if (typeof mod.waitUntil === 'function') mod.waitUntil(pending); })
    .catch(() => {});
}
