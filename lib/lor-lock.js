const GATED = new Set([
  'generate-el',
  'request-esign',
  'mark-signed',
  'request-lor-send',
  'approve',
  'record-response',
  'move-processing',
]);

export function lorLockApplies(action) {
  return GATED.has(String(action || ''));
}

function serviceOf(env) {
  const url = String(env.FF_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.FF_ALERT_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

export async function releasedLorForRef(env, ref, fetcher = fetch) {
  const cfg = serviceOf(env || {});
  if (!cfg.url || !cfg.key) {
    if (env && env.VERCEL_ENV === 'production') return { ok: false, error: 'lor_lock' };
    return { ok: true, skipped: true };
  }
  let response;
  try {
    response = await fetcher(`${cfg.url}/rest/v1/rpc/lor_released_for_ref`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        'Accept-Profile': 'pipeline',
        'Content-Profile': 'pipeline',
      },
      body: JSON.stringify({ p_ref: ref }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, error: 'lor_lock' };
  }
  if (!response.ok) return { ok: false, error: 'lor_lock' };
  const body = await response.json().catch(() => false);
  const released = body === true || body?.lor_released_for_ref === true;
  return released ? { ok: true } : { ok: false, error: 'lor_required' };
}
