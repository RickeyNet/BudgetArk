/**
 * BudgetArk - Support links (desktop / web)
 * File: src/platform/web/supportLinks.ts
 *
 * The phone "Buy Me a Coffee" sheet sells store tips (expo-iap). A desktop
 * has no store, so its sheet offers the developer's own payment pages
 * instead. Those pages open in the user's browser - the app itself makes no
 * network call and never sees a payment.
 *
 * This lives under platform/web on purpose: only TipJarModal.web.tsx imports
 * it, so phone bundles carry no outside payment link (the app stores require
 * tips inside a phone app to go through their own billing).
 *
 * Handles are validated and the URL is built here from fixed hosts, so a
 * typo in a handle hides that button instead of opening a wrong page.
 */

/** Cash App $cashtag WITHOUT the leading "$". Empty = button hidden. */
export const CASH_APP_CASHTAG = "rcode1790";

/** Venmo username WITHOUT the leading "@". Empty = button hidden. */
export const VENMO_USERNAME = "rcode1790";

export type SupportLinkId = "cashApp" | "venmo";

export type SupportLink = Readonly<{
  id: SupportLinkId;
  /** Brand name - shown as-is, never translated. */
  name: string;
  url: string;
}>;

// Cash App: a letter first, then letters/digits, 1-20 characters in all.
const CASHTAG = /^[A-Za-z][A-Za-z0-9]{0,19}$/;
// Venmo: 5-30 letters, digits, hyphens or underscores.
const VENMO = /^[A-Za-z0-9_-]{5,30}$/;

export const cashAppUrl = (cashtag: string): string | null =>
  CASHTAG.test(cashtag) ? `https://cash.app/$${cashtag}` : null;

export const venmoUrl = (username: string): string | null =>
  VENMO.test(username) ? `https://venmo.com/u/${username}` : null;

export const buildSupportLinks = (
  cashtag: string,
  venmoUsername: string,
): SupportLink[] => {
  const links: SupportLink[] = [];
  const cash = cashAppUrl(cashtag);
  if (cash) links.push({ id: "cashApp", name: "Cash App", url: cash });
  const venmo = venmoUrl(venmoUsername);
  if (venmo) links.push({ id: "venmo", name: "Venmo", url: venmo });
  return links;
};

export const SUPPORT_LINKS: readonly SupportLink[] = buildSupportLinks(
  CASH_APP_CASHTAG,
  VENMO_USERNAME,
);
