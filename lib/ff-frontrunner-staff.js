// Staff-only Front Runner product names. Do not import this from the public page.
// "Jody Martin" is still to be confirmed. "Now Capital" replaces the earlier transcription "Charlene Deals Now".
export const FRONT_RUNNER_PRODUCT_NAMES = [
  "Certain Bridge",
  "Green Eco Funding",
  "Now Capital",
  "KPC",
  "Jody Martin (name to confirm)",
];

const LEGACY_PRODUCT_NAMES = {
  "Charlene Deals Now": "Now Capital",
  "Jody Martin": "Jody Martin (name to confirm)",
};

export function canonicalProduct(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (FRONT_RUNNER_PRODUCT_NAMES.includes(text)) return text;
  return LEGACY_PRODUCT_NAMES[text] || "";
}
