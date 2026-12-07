/**
 * BudgetArk - Desktop wording
 * File: src/i18n/desktopWording.ts
 *
 * The translation trees were written for phones: "stays on this phone",
 * "your phone's Settings". The Windows/Linux app shows the same trees, and
 * there those sentences name the wrong machine. This module turns a phone
 * tree into its desktop twin when the app starts on desktop (see index.ts).
 * Phones never run it, so phone copy is byte-for-byte what the locale
 * files say.
 *
 * Two mechanisms, on purpose:
 *
 *  1. Word rules per language swap the phone word for the computer word.
 *     A rule rather than ~60 rewritten strings per language, so a new
 *     "on this phone" sentence is right on desktop the day it is written
 *     and the two copies cannot drift apart.
 *  2. Whole-string overrides (desktopOverrides.ts) for the few sentences
 *     that are wrong in substance, not just in one word: reinstalling does
 *     not erase data on a computer, and there is no share sheet.
 *
 * Strings about the partner's phone, and the two idioms that only look like
 * a match ("phone number", "phone home"), are listed in KEEP_PHONE_WORDING
 * and left alone. The test fails if any other string still names a phone
 * after the rules ran, so a new string cannot slip through unnoticed.
 *
 * Pure: no react-native or expo imports, so Jest can run it.
 */

import { DESKTOP_OVERRIDES } from "./desktopOverrides";
import type { SupportedLanguage } from "./pickLanguage";

type Tree = { readonly [key: string]: string | Tree };

/**
 * Keys (exact, or a prefix ending in ".") whose phone wording stays on
 * desktop. Partner sync talks about the OTHER device, which is a phone;
 * revisit these when the desktop app can pair.
 */
export const KEEP_PHONE_WORDING: readonly string[] = [
  // "No email, phone number, ..." - a phone number, not a device.
  "onboarding.name.privacyText",
  // "tax tables that never phone home" - an idiom.
  "data.spotlights.take-home-pay.blurb",
  // The partner's phone.
  "profile.connections.partnerSync.",
  "budget.inbox.skipped.subtitle",
  "budget.inbox.skipped.reason.partner",
  "budget.inbox.approved.subtitle",
  "debts.benefits.card.removeBody",
  "data.coachmarks.Profile.steps.profile-sync-data.",
  "data.templates.couple.description",
];

const keepsPhoneWording = (key: string): boolean =>
  KEEP_PHONE_WORDING.some((kept) =>
    kept.endsWith(".") ? key.startsWith(kept) : key === kept
  );

/**
 * [pattern, replacement] in order; first rules are the special cases. The
 * replacements were chosen so every inflected form stays grammatical with a
 * plain stem swap:
 *  - ru / uk: both nouns are masculine with the same endings.
 *  - sv: both nouns are common gender; only the definite form differs.
 *  - nb: both nouns take the same endings.
 *  - de: "Gerät" (device), not "Computer". Telefon and Handy are neuter and
 *    Computer is masculine, so a swap would break every article and
 *    possessive; Gerät is neuter and already the more common word in the
 *    German tree.
 */
const WORD_RULES: Readonly<Record<SupportedLanguage, readonly (readonly [RegExp, string])[]>> = {
  en: [[/\bphone/gi, "computer"]],
  de: [
    [/Telefonsprache/g, "Gerätesprache"],
    [/Telefonwechsel/g, "Gerätewechsel"],
    [/Telefon|Handy/gi, "Gerät"],
  ],
  ru: [[/телефон/gi, "компьютер"]],
  uk: [
    // Genitive: телефону, but комп'ютера.
    [/телефону/gi, "комп'ютера"],
    [/телефон/gi, "комп'ютер"],
  ],
  sv: [
    [/telefonen/gi, "datorn"],
    [/telefon/gi, "dator"],
  ],
  nb: [[/telefon/gi, "datamaskin"]],
};

/** What still counts as "names a phone" per language (used by the test). */
export const PHONE_WORD: Readonly<Record<SupportedLanguage, RegExp>> = {
  en: /\bphone/i,
  de: /telefon|handy|smartphone/i,
  ru: /телефон|смартфон/i,
  uk: /телефон|смартфон/i,
  sv: /telefon|mobil/i,
  nb: /telefon|mobil/i,
};

/** Keeps "PHONE" → "COMPUTER" and "Phone" → "Computer". */
const matchCase = (found: string, replacement: string): string => {
  if (found.length > 1 && found === found.toUpperCase() && found !== found.toLowerCase()) {
    return replacement.toUpperCase();
  }
  const first = found.charAt(0);
  if (first !== first.toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
};

/** One string through the language's word rules. */
export const applyDesktopWordRules = (
  language: SupportedLanguage,
  text: string
): string =>
  WORD_RULES[language].reduce(
    (current, [pattern, replacement]) =>
      current.replace(pattern, (found) => matchCase(found, replacement)),
    text
  );

/**
 * The desktop twin of a phone translation tree. Returns a new tree with
 * the same keys; the input is not modified.
 */
export const toDesktopWording = <T extends Tree>(
  language: SupportedLanguage,
  tree: T
): T => {
  const overrides: Readonly<Record<string, string>> = DESKTOP_OVERRIDES[language];
  const walk = (node: Tree, prefix: string): Tree => {
    const out: { [key: string]: string | Tree } = {};
    for (const [name, value] of Object.entries(node)) {
      const key = prefix ? `${prefix}.${name}` : name;
      if (typeof value !== "string") out[name] = walk(value, key);
      else if (key in overrides) out[name] = overrides[key];
      else if (keepsPhoneWording(key)) out[name] = value;
      else out[name] = applyDesktopWordRules(language, value);
    }
    return out;
  };
  return walk(tree, "") as T;
};
