// Lead-facing wording for the Facebook click-to-WhatsApp fact find.
// The disclosure and the repossession warning match the fact-find page.
// No fees, rates, or offers belong in this copy.

export const FIRM_LINE = 'Posfin Capital Limited, FCA FRN 913022';
export const BROKER_LINE = 'Posfin Capital Limited is an authorised credit broker and not a lender.';
export const WARNING_LINE = 'YOUR HOME MAY BE REPOSSESSED IF YOU DO NOT KEEP UP REPAYMENTS ON A MORTGAGE OR ANY OTHER DEBT SECURED ON IT.';
export const FACTFIND_LINE = 'This is a fact find, not an application and not an offer of finance.';
export const PORTAL_HOLD = 'Your Posfin portal opens once we have confirmed your passport. Nothing is sent to a lender by viewing your fact find.';

export const LIZZY_WA_E164 = '447376630658';
export const LIZZY_WA_DISPLAY = '+44 7376 630658';
export const OFFICE_DISPLAY = '020 8191 9228';
export const OFFICE_TEL = 'tel:+442081919228';

// Ads are click-to-WhatsApp on Lizzy's line only. There is no website redirect and no split.
export function adDestination() {
  return {
    channel: 'whatsapp',
    split: false,
    websiteRedirect: false,
    display: LIZZY_WA_DISPLAY,
    url: `https://wa.me/${LIZZY_WA_E164}`,
  };
}
