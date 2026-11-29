// Product card names for the Scorecard. Add a product by inserting one entry
// before the Main Bridge fallback. The first matching entry wins.
import { isLand } from "./ff-routing.js";

export const PRODUCT_LABELS = [
  {
    id: "back_to_back",
    label: "Back-to-back (Front Runner + Main Bridge)",
    test: (a) => String(a.front_runner || "") === "Yes",
  },
  {
    id: "acquisition",
    label: "Acquisition",
    test: (a) => /acquisition/i.test(String(a.purpose || "")),
  },
  {
    id: "purchase_refurb",
    label: "Purchase & Refurb",
    test: (a) => /purchase|auction|refurb|chain break/i.test(String(a.purpose || "")),
  },
  {
    id: "development",
    label: "Development",
    test: (a) => /development/i.test(String(a.purpose || "")) || (isLand(a) && a.funding_build === "Yes"),
  },
  {
    id: "business_funding",
    label: "Business Funding",
    test: (a) => /business|working capital/i.test(String(a.purpose || "")),
  },
  {
    id: "bank_bridge",
    label: "Bank Bridge",
    test: (a) => /refinance/i.test(String(a.purpose || "")) && /Refinance to a (residential|buy-to-let|commercial) mortgage/.test(String(a.exit_plan || "")),
  },
  {
    id: "main_bridge",
    label: "Main Bridge",
    test: () => true,
  },
];

export function productEntry(answers) {
  const a = answers || {};
  return PRODUCT_LABELS.find((entry) => entry.test(a)) || PRODUCT_LABELS[PRODUCT_LABELS.length - 1];
}

export function productLabel(answers) {
  return productEntry(answers).label;
}

export function scorecardTitle(answers) {
  return `Scorecard — ${productLabel(answers)}`;
}

export function storedProductLabel(answers) {
  const saved = answers && answers.raw_answers && typeof answers.raw_answers.product_label === "string"
    ? answers.raw_answers.product_label.trim()
    : "";
  return saved || productLabel(answers);
}

export function storedScorecardTitle(answers) {
  return `Scorecard — ${storedProductLabel(answers)}`;
}
