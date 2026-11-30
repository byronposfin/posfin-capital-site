function on(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'on' || text === 'yes';
}

function off(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return text === '0' || text === 'false' || text === 'off' || text === 'no';
}

// Production stays off until FEATURE_LENDER_INTEL is set. An unset flag is on
// for a Vercel preview only, so the draft desk can be reviewed before Byron
// turns the production switch on.
export function lenderIntelEnabled(env = process.env) {
  if (off(env.FEATURE_LENDER_INTEL)) return false;
  if (on(env.FEATURE_LENDER_INTEL)) return true;
  return String(env.VERCEL_ENV || '') === 'preview';
}
