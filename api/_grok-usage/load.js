// Private helper. The _grok-usage folder is not a Vercel route.
// snapshot.json is the hand-maintained Grok Bot usage snapshot. Replace the file to refresh it.

import { readFileSync } from 'node:fs';

export function readGrokUsageFile() {
  return JSON.parse(readFileSync(new URL('./snapshot.json', import.meta.url), 'utf8'));
}
