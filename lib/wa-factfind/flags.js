// Automated WhatsApp sending stays off until 658 is on the Cloud API.
// The phone app and WhatsApp Web cannot run at the same time as the Cloud API
// on the same number. Capture, the engine, staff assist, and the pages stay on.

function on(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'on' || text === 'yes';
}

export function autosendEnabled(env = process.env) {
  return on(env.FEATURE_WA_FACTFIND_AUTOSEND);
}
