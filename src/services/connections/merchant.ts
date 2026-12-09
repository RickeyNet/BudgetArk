/**
 * BudgetArk - Bank Connections: Merchant Normalization + Rule Matching
 * File: src/services/connections/merchant.ts
 *
 * Bank transaction descriptions arrive noisy ("COSTCO WHSE #1234 06/28",
 * "SQ *BLUE BOTTLE COFFEE"). normalizeMerchant collapses them into a stable
 * key that survives store numbers and dates, so one remembered rule covers
 * every visit to the same merchant. Pure - node-testable.
 */

import type {
  BudgetEntryType,
  MerchantRule,
  PendingTransaction,
} from "../../types";
import { sanitizeTextInput } from "../../utils/sanitize";
import { US_PLACES_BY_STATE } from "../../data/usPlaces";
import { entryPersonIds, personAssignmentFields } from "../../utils/entryPeople";

/**
 * The people an expense from this merchant should be assigned to: the
 * matched rule's (one or many), else the account-level "whose card is
 * this" person, else nobody. Shared by ingest and replanInboxForRules so a
 * rule edit re-derives exactly what a fresh ingest would.
 */
export const suggestedPeopleFor = (
  rule: MerchantRule | undefined,
  cardPersonId: string | undefined,
): string[] => {
  const fromRule = rule ? entryPersonIds(rule) : [];
  if (fromRule.length > 0) return fromRule;
  return cardPersonId ? [cardPersonId] : [];
};

/**
 * The business a transaction from this merchant should be tagged with: the
 * matched rule's, but only when the transaction runs the same direction as
 * the rule. A rule saved from a client's deposit tags that client's future
 * deposits as the business's income; a rule saved from a business expense
 * deliberately does NOT tag the same merchant's refunds, which would
 * otherwise be reported as money the business earned. Shared by ingest,
 * replanInboxForRules and rule auto-approval.
 */
export const suggestedBusinessFor = (
  rule: MerchantRule | undefined,
  type: BudgetEntryType,
): string | undefined => (rule && rule.type === type ? rule.businessId : undefined);

const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

export const MERCHANT_KEY_MAX_LENGTH = 40;

/** Minimum key length before prefix matching is allowed (avoids "SQ" matching everything). */
export const MIN_PREFIX_MATCH_LENGTH = 6;

/**
 * Tokens that carry no merchant identity: pure digits, store #1234, dates,
 * and long reference ids. A long token only counts as a reference id when
 * it has a digit in it - the earlier form dropped any 10+ letter word, so
 * "ALBERTSONS" had no key at all and could never carry a rule.
 */
const NOISE_TOKEN =
  /^(#?\d+|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|(?=[A-Z]*\d)[A-Z0-9]{10,})$/;

/** A 10+ letter word, which keys made before the fix above left out. */
const LEGACY_DROPPED_WORD = /^[A-Z]{10,}$/;

/** "%20" and friends as the printable ASCII they stand for. */
const decodePercentEscapes = (text: string): string =>
  text.replace(/%([2-7][0-9A-Fa-f])/g, (whole, hex: string) => {
    const code = parseInt(hex, 16);
    return code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : whole;
  });

/** State code -> its place names, split from the data file on first use. */
const placeSets = new Map<string, ReadonlySet<string>>();
const placesIn = (state: string): ReadonlySet<string> | undefined => {
  const cached = placeSets.get(state);
  if (cached) return cached;
  if (!Object.prototype.hasOwnProperty.call(US_PLACES_BY_STATE, state)) return undefined;
  const places = new Set(US_PLACES_BY_STATE[state].split("|"));
  placeSets.set(state, places);
  return places;
};

const PLACE_WORD_SHORT: Readonly<Record<string, string>> = {
  SAINT: "ST",
  SAINTE: "STE",
  MOUNT: "MT",
  FORT: "FT",
};

/** Longest city name tried, in words ("SOUTH SALT LAKE CITY"). */
const MAX_CITY_WORDS = 4;
/**
 * Banks cut a long city off ("COEUR D ALEN"). A cut-off name is accepted
 * as the start of a real one only from this many letters, so a short
 * ordinary word is never taken for half a city.
 */
const MIN_TRUNCATED_CITY_LENGTH = 11;

const isPlace = (state: string, words: readonly string[]): boolean => {
  const places = placesIn(state);
  if (!places) return false;
  const name = words
    .map((word) => word.replace(/[^A-Z0-9]/g, ""))
    .map((word) => PLACE_WORD_SHORT[word] ?? word)
    .join("");
  if (places.has(name)) return true;
  if (name.length < MIN_TRUNCATED_CITY_LENGTH) return false;
  for (const place of places) {
    if (place.startsWith(name)) return true;
  }
  return false;
};

/**
 * Cut a trailing "<city> <state>" (and a "US" after it) off the key's
 * tokens, so every store of a chain shares one key. Deliberately strict:
 * the city has to be a real place in that state (data/usPlaces.ts) and at
 * least one word of the name has to remain. A state code with no known
 * city before it is left alone - "SMITH & CO" and "PAYPAL EBAY CA" are not
 * locations, and a wrong cut would hand one merchant another's rule.
 * Only the key drops the location; displayMerchantName still shows it.
 */
const withoutTrailingLocation = (tokens: readonly string[]): readonly string[] => {
  let end = tokens.length;
  if (end >= 3 && (tokens[end - 1] === "US" || tokens[end - 1] === "USA")) end -= 1;
  const state = tokens[end - 1];
  if (!state || state.length !== 2) return tokens;
  const cityEnd = end - 1;
  for (let words = Math.min(MAX_CITY_WORDS, cityEnd - 1); words >= 1; words -= 1) {
    if (isPlace(state, tokens.slice(cityEnd - words, cityEnd))) {
      return tokens.slice(0, cityEnd - words);
    }
  }
  return tokens;
};

/**
 * Words some banks (credit unions mostly) put in front of every line to
 * say which way the money went: "Withdrawal SIG DEBIT CARD COSTCO",
 * "Deposit ACH ACME PAYROLL". The amount's sign already says that.
 */
const DIRECTION_WORDS: ReadonlySet<string> = new Set([
  "WITHDRAWAL",
  "WITHDRAWL",
  "DEPOSIT",
]);

/**
 * How the card was used, which banks print before the vendor. Whole
 * phrases only, longest first - a lone "CARD", "PIN" or "CHECK" can be the
 * start of a real name ("PIN HIGH GOLF"), so single words are listed only
 * where no vendor starts with them.
 */
const CARD_CHANNEL_PHRASES: readonly (readonly string[])[] = [
  ["RECURRING", "PAYMENT", "AUTHORIZED", "ON"],
  ["PURCHASE", "AUTHORIZED", "ON"],
  ["SIGNATURE", "DEBIT", "CARD"],
  ["SIG", "DEBIT", "CARD"],
  ["PIN", "DEBIT", "CARD"],
  ["VISA", "DEBIT", "CARD"],
  ["DEBIT", "CARD", "PURCHASE"],
  ["CHECK", "CARD", "PURCHASE"],
  ["POINT", "OF", "SALE"],
  ["DEBIT", "CARD"],
  ["CHECK", "CARD"],
  ["CARD", "PURCHASE"],
  ["POS", "PURCHASE"],
  ["POS", "DEBIT"],
  ["POS", "WITHDRAWAL"],
  ["SIG", "PURCHASE"],
  ["PIN", "PURCHASE"],
  ["ACH", "WITHDRAWAL"],
  ["ACH", "DEPOSIT"],
  ["ACH", "DEBIT"],
  ["ACH", "CREDIT"],
  ["CHECKCARD"],
  ["POS"],
  ["ACH"],
];

/**
 * Drop a leading direction word and card-channel phrases from a name's
 * words (display name and merchant key alike, compared in upper case).
 * Deliberately never empties the name: "Deposit" on its own,
 * or "Withdrawal Debit Card" with no vendor after it, is shown as the bank
 * wrote it, because that is all there is to tell the line by.
 */
const withoutBankPrefix = (tokens: readonly string[]): readonly string[] => {
  const upper = tokens.map((token) => token.toUpperCase());
  let start = 0;
  if (DIRECTION_WORDS.has(upper[0]) && tokens.length > 1) start = 1;
  for (;;) {
    const phrase = CARD_CHANNEL_PHRASES.find(
      (words) =>
        start + words.length < tokens.length &&
        words.every((word, i) => upper[start + i] === word),
    );
    if (!phrase) break;
    start += phrase.length;
  }
  return start === 0 ? tokens : tokens.slice(start);
};

/** normalizeMerchant runs once per rule per match; remember recent keys. */
const KEY_CACHE_LIMIT = 2000;
const keyCache = new Map<string, string>();

/**
 * Collapse a raw bank description into a stable merchant key:
 * uppercase, control chars stripped, percent-escapes decoded,
 * punctuation-collapsed, noise tokens (store numbers, dates, reference
 * ids) dropped, a store number glued to a word cut off ("WM1234" -> "WM"),
 * a leading "WITHDRAWAL SIG DEBIT CARD" and the like dropped
 * (withoutBankPrefix - it used 26 of the 40 characters, so two stores
 * alike in their first 14 shared a key and a rule), a trailing city and state dropped (withoutTrailingLocation), capped at
 * 40 chars. Returns "" for descriptions with no usable identity.
 *
 * Keys are persisted (rules, inbox items, entries), and ones saved before
 * this function was tightened are still out there - on this phone and on a
 * partner's older build. Never compare a stored key with ===; go through
 * matchMerchantRule, which re-normalizes both sides. Running this on one
 * of its own keys gives the current form of that key.
 */
export const normalizeMerchant = (description: string): string => {
  const cached = keyCache.get(description);
  if (cached !== undefined) return cached;
  const key = computeMerchantKey(description);
  if (keyCache.size >= KEY_CACHE_LIMIT) keyCache.clear();
  keyCache.set(description, key);
  return key;
};

/**
 * The current form of a stored merchant key. Keys on entries, inbox items
 * and ignore lists were saved by whichever build made them; anything that
 * groups or compares stored keys goes through this on both sides.
 */
export const currentMerchantKey = (key: string | undefined): string =>
  key ? normalizeMerchant(key) || key : "";

const computeMerchantKey = (description: string): string => {
  const cleaned = decodePercentEscapes(sanitizeTextInput(description))
    .toUpperCase()
    .replace(/#\d+/g, " ")
    .replace(/[%*_|,;:~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const tokens = cleaned
    .split(" ")
    .filter((token) => !NOISE_TOKEN.test(token))
    .map((token) => token.replace(/([A-Z])\d{3,}$/, "$1"));
  return withoutTrailingLocation(withoutBankPrefix(tokens))
    .join(" ")
    .slice(0, MERCHANT_KEY_MAX_LENGTH)
    .trim();
};

/**
 * What the key for this merchant was before long words were kept:
 * "PLAYSTATION NETWORK" used to be saved as "NETWORK". Returns "" when the
 * old key is no different or was empty.
 */
const legacyMerchantKey = (merchant: string): string => {
  const legacy = merchant
    .split(" ")
    .filter((token) => !LEGACY_DROPPED_WORD.test(token))
    .join(" ");
  return legacy === merchant ? "" : legacy;
};

/**
 * Vendor names whose own digits or symbols must survive displayMerchantName
 * (which removes runs of three or more digits). One- and two-digit names
 * ("Super 1", "Motel 6", "Forever 21", "Phillips 66") need no entry - the
 * rule already keeps them. Add a name here when a real store loses part of
 * its name; patterns are matched case-insensitively against the bank text.
 */
const PROTECTED_VENDOR_NAMES: readonly RegExp[] = [
  // Vanity phone-number brands: 1-800-FLOWERS, 1800CONTACTS, 1-800-GOT-JUNK,
  // 1-888-..., 1-877-... and the "800 FLOWERS" short form.
  /\b1[- ]?8(?:00|33|44|55|66|77|88)[- ]?[A-Z][A-Z-]*/gi,
  /\b800[- ]?(?:FLOWERS|CONTACTS|PETMEDS)\b/gi,
  // 365: Microsoft/Office subscriptions, Whole Foods' 365 brand, 365 Retail
  // Markets vending.
  /\b(?:MICROSOFT|MSFT|OFFICE|WINDOWS|DYNAMICS|M)[ ]?365\b/gi,
  /\b365[ ](?:BY|MARKET|MARKETS|RETAIL|EVERYDAY)\b/gi,
  /\b(?:WHOLE ?FOODS|WHOLEFDS|WFM)[ ]365\b/gi,
  // 360: Capital One 360, Norton 360, Xbox 360, Insta360, Studio 360.
  /\b(?:CAPITAL ONE|CAPITALONE|NORTON|XBOX|INSTA|STUDIO|GARMIN)[ ]?360\b/gi,
  /\b360[ ](?:CHECKING|SAVINGS|PERFORMANCE)\b/gi,
  // Retirement and college plans: 401K, 401(k), 403B, 457B, 529 plan.
  /\b(?:401|403|457)[ ]?[KB]\b/gi,
  /\b529[ ](?:PLAN|COLLEGE|SAVINGS)\b/gi,
  // Other names with a long number in them.
  /\b1000[ ]?BULBS\b/gi,
  /\b(?:INDY|INDIANAPOLIS|DAYTONA)[ ]500\b/gi,
  /\bFORMULA[ ]409\b/gi,
  /\bBLINK[- ]?182\b/gi,
  /\b(?:UFC|FIAT|PORSCHE|BOEING|PELOTON|PRODUCT)[ ]\d{3}\b/gi,
];

/** First private-use code point; each protected name is parked as one. */
const MASK_BASE = 0xe000;
const MASK_CHAR = /[\uE000-\uF8FF]/g;

/** A real month/day pair, so "24/7" is kept and "06/28" is not. */
const isCalendarPair = (month: string, day: string): boolean => {
  const m = Number(month);
  const d = Number(day);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
};

const ACH_FIELD = /\s+(?:TYPE|ID|CO|NAME|DATA):\s/i;
const ACH_COMPANY = /\bCO:\s*(.+?)(?=\s+(?:TYPE|ID|NAME|DATA):|$)/i;
const ONLY_BANK_WORDS = /^(?:\s*(?:WITHDRAWA?L|DEPOSIT|ACH|DEBIT|CREDIT))*\s*$/i;

/**
 * Cut the labelled fields some banks append to an ACH line: "GUSTO TYPE:
 * PAYROLL ID: 9138864001 CO: GUSTO" is shown as "GUSTO". When nothing but
 * "Deposit ACH" comes before the fields, the CO: company is the name.
 * Display only - colons are gone from stored keys, so a key cannot be cut
 * the same way and old rules would stop matching.
 */
const withoutAchFields = (text: string): string => {
  const field = ACH_FIELD.exec(text);
  if (!field) return text;
  const lead = text.slice(0, field.index);
  if (!ONLY_BANK_WORDS.test(lead)) return lead;
  const company = ACH_COMPANY.exec(text)?.[1]?.trim();
  return company ? `${lead} ${company}` : text;
};

/**
 * A readable name for a bank transaction, for showing and for the default
 * entry name. Unlike normalizeMerchant (a matching key saved on rules - do
 * not change it for looks) this keeps the bank's casing and short numbers,
 * and only removes what is noise to a person:
 *  - percent-encoded text is decoded ("%20" is a space), then symbols that
 *    are never part of a name (% * # _ | ~ and the like) become spaces;
 *    & ' - . / + stay, so AT&T, McDonald's, 7-Eleven and Disney+ survive;
 *  - "#1234" store numbers and calendar dates go;
 *  - any run of three or more digits goes, even glued to letters
 *    ("STORE036780"); one- and two-digit numbers stay ("Super 1");
 *  - names in PROTECTED_VENDOR_NAMES are kept whole.
 *  - a leading "Withdrawal" / "Deposit" and how the card was used ("SIG
 *    DEBIT CARD", "POS", "ACH") go (withoutBankPrefix); the amount's sign
 *    says it. Labelled ACH fields after the name go too (withoutAchFields).
 * Falls back to the bank's own text when nothing readable is left. The raw
 * description stays stored untouched - matching and detection read that.
 */
export const displayMerchantName = (description: string): string => {
  const raw = sanitizeTextInput(description)
    .replace(MASK_CHAR, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return "";

  // Only printable ASCII escapes; a "%" before anything else is a symbol.
  let text = withoutAchFields(decodePercentEscapes(raw));

  // Store numbers and symbols go first, so "MICROSOFT*365" is protected
  // as "MICROSOFT 365".
  text = text
    .replace(/#\s?\d+/g, " ")
    .replace(/[%*#_|~;:,!?@$^=<>()[\]{}"\\`]+/g, " ")
    .replace(/\s+/g, " ");

  const kept: string[] = [];
  for (const pattern of PROTECTED_VENDOR_NAMES) {
    text = text.replace(pattern, (match) => {
      kept.push(match);
      return String.fromCharCode(MASK_BASE + kept.length - 1);
    });
  }

  const cleaned = text
    .replace(
      /(^|[^\d/-])(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?(?![\d/])/g,
      (whole, lead: string, month: string, day: string) =>
        isCalendarPair(month, day) ? `${lead} ` : whole,
    )
    .replace(
      /(^|[^\d/-])(\d{1,2})-(\d{1,2})-(?:\d{4}|\d{2})(?![\d-])/g,
      (whole, lead: string, month: string, day: string) =>
        isCalendarPair(month, day) ? `${lead} ` : whole,
    )
    .replace(/\d{3,}/g, " ");

  const tokens = cleaned
    .split(/\s+/)
    .map((token) =>
      token === "&" ? token : token.replace(/^[-./&+']+/, "").replace(/[-./&]+$/, ""),
    )
    .filter((token) => token.length > 0);
  while (tokens[0] === "&") tokens.shift();
  while (tokens[tokens.length - 1] === "&") tokens.pop();

  const name = withoutBankPrefix(tokens)
    .join(" ")
    .replace(MASK_CHAR, (mask) => kept[mask.charCodeAt(0) - MASK_BASE] ?? "")
    .trim();
  return name || raw;
};

/**
 * The rename to remember on a rule, or undefined when the user kept the
 * bank's text or the tidied default (displayMerchantName). `savedName` is
 * what the Review Inbox saved (already through sanitizeTextInput);
 * `bankDescription` is the provider's raw text, so it
 * is sanitized the same way before comparing - otherwise a control
 * character in the bank text made an untouched name look "renamed" and
 * pinned the bank's own text as a rename rule.
 */
export const renameForRule = (
  savedName: string,
  bankDescription: string,
): string | undefined => {
  const saved = savedName.trim();
  if (!saved) return undefined;
  // The inbox pre-fills the tidied display name, so that counts as
  // untouched too - otherwise every approval would pin one visit's text
  // as the merchant's rename.
  if (saved === sanitizeTextInput(bankDescription).trim()) return undefined;
  if (saved === displayMerchantName(bankDescription)) return undefined;
  return saved;
};

/**
 * Find the rule for a merchant key. Exact match wins; otherwise the longest
 * prefix relationship (either direction, both sides >= MIN_PREFIX_MATCH_LENGTH)
 * so "COSTCO WHSE" still matches a rule saved as "COSTCO WHSE GAS".
 */

export const matchMerchantRule = (
  merchant: string,
  rules: MerchantRule[],
): MerchantRule | undefined => {
  if (!merchant) return undefined;
  const exact = rules.find((rule) => rule.merchantKey === merchant);
  if (exact) return exact;

  // Either side may be a key saved by an older build (see
  // normalizeMerchant), so compare the current form of both. Several old
  // per-store rules can land on one key; the most recently edited wins.
  const current = currentMerchantKey(merchant);
  const keyed = rules.map((rule) => ({
    rule,
    key: currentMerchantKey(rule.merchantKey),
  }));
  let same: MerchantRule | undefined;
  for (const { rule, key } of keyed) {
    if (key !== current) continue;
    if (!same || rule.updatedAt > same.updatedAt) same = rule;
  }
  if (same) return same;

  let best: MerchantRule | undefined;
  let bestLength = 0;
  if (current.length >= MIN_PREFIX_MATCH_LENGTH) {
    for (const { rule, key } of keyed) {
      if (key.length < MIN_PREFIX_MATCH_LENGTH) continue;
      const shorter = Math.min(key.length, current.length);
      const isPrefix = key.startsWith(current) || current.startsWith(key);
      if (isPrefix && shorter > bestLength) {
        best = rule;
        bestLength = shorter;
      }
    }
  }
  if (best) return best;

  // Last: a rule saved while long words were still being dropped.
  const legacy = legacyMerchantKey(current);
  return legacy
    ? rules.find((rule) => rule.merchantKey === legacy)
    : undefined;
};

export interface AutoApprovable {
  item: PendingTransaction;
  rule: MerchantRule;
}

/**
 * Inbox items an "approve" rule may turn into entries without review.
 * Deliberately conservative - these always stay for the user:
 *  - pending transactions (the posted amount can still change, e.g. tips);
 *  - transferLikely / duplicateLikely items (same exclusions as the bulk
 *    "Approve N with suggested categories" bar);
 *  - items with no usable merchant key.
 * Pure - the service loops the selection through approvePendingTransaction.
 */
export const selectAutoApprovable = (
  items: readonly PendingTransaction[],
  rules: MerchantRule[],
): AutoApprovable[] => {
  const result: AutoApprovable[] = [];
  for (const item of items) {
    if (item.pending || item.duplicateLikely) continue;
    if (!item.merchant) continue;
    const rule = matchMerchantRule(item.merchant, rules);
    if (rule?.action !== "approve") continue;
    // Card payments usually match the transfer heuristic, so a rule that
    // logs them on a debt is the user's explicit "this IS that payment" -
    // it applies anyway. Every other approve rule still waits.
    if (item.transferLikely && !rule.debtId) continue;
    result.push({ item, rule });
  }
  return result;
};

export interface InboxReplan {
  /** Items whose suggestedCategory changed under the current rule set. */
  updatedItems: PendingTransaction[];
  /** Items now covered by an "ignore" rule - to be dismissed. */
  dismissIds: string[];
}

/**
 * Re-derive inbox items' rule outcomes after the rule set changed (a rule was
 * edited, retargeted, or deleted). Each item is re-matched against the FULL
 * current rule set - so deleting one rule can hand an item to another rule
 * that also prefix-matches it, exactly as a fresh ingest would.
 *
 * `personIdByAccount` is the account-level "whose card is this" fallback
 * (ExternalAccountLink.personId keyed by externalAccountId) - without it a
 * rule edit would wipe card-derived person suggestions that a fresh ingest
 * would have re-applied.
 */
export const replanInboxForRules = (
  items: PendingTransaction[],
  rules: MerchantRule[],
  now: string,
  personIdByAccount?: ReadonlyMap<string, string>,
): InboxReplan => {
  const updatedItems: PendingTransaction[] = [];
  const dismissIds: string[] = [];
  for (const item of items) {
    const rule = item.merchant
      ? matchMerchantRule(item.merchant, rules)
      : undefined;
    if (rule?.action === "ignore") {
      dismissIds.push(item.id);
      continue;
    }
    const suggestedCategory = rule?.category;
    const suggestedName = rule?.renameTo;
    const suggestedBusinessId = suggestedBusinessFor(rule, item.suggestedType);
    const people =
      item.suggestedType === "expense"
        ? suggestedPeopleFor(rule, personIdByAccount?.get(item.externalAccountId))
        : [];
    const { personId: suggestedPersonId, personIds: suggestedPersonIds } =
      personAssignmentFields(people);
    const currentPeople = entryPersonIds({
      personId: item.suggestedPersonId,
      personIds: item.suggestedPersonIds,
    });
    // Bills and earners' income alike; approval checks the type match.
    const suggestedRecurringId = rule?.recurringEntryId;
    const suggestedDebtId =
      item.suggestedType === "expense" ? rule?.debtId : undefined;
    if (
      suggestedCategory !== item.suggestedCategory ||
      suggestedName !== item.suggestedName ||
      suggestedBusinessId !== item.suggestedBusinessId ||
      !sameIds(people, currentPeople) ||
      suggestedRecurringId !== item.suggestedRecurringId ||
      suggestedDebtId !== item.suggestedDebtId
    ) {
      updatedItems.push({
        ...item,
        suggestedCategory,
        suggestedName,
        suggestedBusinessId,
        suggestedPersonId,
        suggestedPersonIds,
        suggestedRecurringId,
        suggestedDebtId,
        updatedAt: now,
      });
    }
  }
  return { updatedItems, dismissIds };
};
