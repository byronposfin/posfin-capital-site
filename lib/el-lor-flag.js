function on(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'on' || text === 'yes';
}

export function elLorEnabled(env = process.env) {
  return on(env.FEATURE_EL_LOR_DESK);
}

export const LEGACY_LOR_MESSAGE = 'This lender-copy LOR is retired. The Lending Options Report is created when the address is saved, built by Lizzie, approved by Byron or Chris, and released by staff. Set LEGACY_LOR_DESK=on to restore this page.';

export function legacyLorEnabled(env = process.env) {
  return on(env.LEGACY_LOR_DESK);
}
