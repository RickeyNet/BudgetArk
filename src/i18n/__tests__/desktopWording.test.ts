/**
 * BudgetArk - Desktop wording tests
 * File: src/i18n/__tests__/desktopWording.test.ts
 *
 * The desktop app rewords the phone translation trees at startup. These
 * tests pin what that must never break (keys, placeholders, the phone
 * trees themselves) and what it must achieve: outside the listed
 * exceptions, no desktop string still calls the machine a phone - so a new
 * "on this phone" sentence either gets reworded by the rules or fails here
 * until someone decides what it should say.
 */

import { en } from "../locales/en";
import { de } from "../locales/de";
import { ru } from "../locales/ru";
import { uk } from "../locales/uk";
import { sv } from "../locales/sv";
import { nb } from "../locales/nb";
import {
  applyDesktopWordRules,
  KEEP_PHONE_WORDING,
  PHONE_WORD,
  toDesktopWording,
} from "../desktopWording";
import { DESKTOP_OVERRIDES } from "../desktopOverrides";
import type { SupportedLanguage } from "../pickLanguage";

type Tree = { readonly [key: string]: string | Tree };

const flatten = (tree: Tree, prefix = ""): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
};

const placeholders = (s: string): string[] =>
  Array.from(s.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g), (m) => m[1]).sort();

const kept = (key: string): boolean =>
  KEEP_PHONE_WORDING.some((k) => (k.endsWith(".") ? key.startsWith(k) : key === k));

const LOCALES: Record<SupportedLanguage, Tree> = { en, de, ru, uk, sv, nb };
const LANGUAGES = Object.keys(LOCALES) as SupportedLanguage[];
const enFlat = flatten(en);

describe.each(LANGUAGES)("desktop wording: %s", (language) => {
  const phone = flatten(LOCALES[language]);
  const before = JSON.stringify(LOCALES[language]);
  const desktop = flatten(toDesktopWording(language, LOCALES[language]));

  it("keeps the key set and leaves the phone tree untouched", () => {
    expect(Object.keys(desktop)).toEqual(Object.keys(phone));
    expect(JSON.stringify(LOCALES[language])).toBe(before);
  });

  it("keeps every placeholder", () => {
    for (const key of Object.keys(phone)) {
      expect([key, placeholders(desktop[key])]).toEqual([key, placeholders(phone[key])]);
    }
  });

  it("names a phone only in the listed exceptions", () => {
    const stillPhone = Object.keys(desktop).filter(
      (key) => PHONE_WORD[language].test(desktop[key]) && !kept(key)
    );
    expect(stillPhone).toEqual([]);
  });

  it("leaves the listed exceptions exactly as written", () => {
    for (const key of Object.keys(phone).filter(kept)) {
      expect(desktop[key]).toBe(phone[key]);
    }
  });

  it("uses each override, and each override replaces a real key", () => {
    for (const [key, value] of Object.entries(DESKTOP_OVERRIDES[language])) {
      expect(enFlat[key]).toBeDefined();
      expect(desktop[key]).toBe(value);
      expect(value.trim()).not.toBe("");
      expect(placeholders(value)).toEqual(placeholders(enFlat[key]));
    }
  });
});

describe("desktop wording rules", () => {
  it("actually rewords the phone strings it is for", () => {
    const phone = flatten(en);
    const desktop = flatten(toDesktopWording("en", en));
    expect(phone["common.loadError.message"]).toContain("this phone");
    expect(desktop["common.loadError.message"]).toContain("this computer");
    expect(desktop["modals.guard.backup.sectionTitle"]).toBe("BACKUPS ON THIS COMPUTER");
  });

  it("every listed exception still exists", () => {
    const keys = Object.keys(enFlat);
    for (const entry of KEEP_PHONE_WORDING) {
      expect([entry, keys.some((k) => (entry.endsWith(".") ? k.startsWith(entry) : k === entry))]).toEqual([entry, true]);
    }
  });

  it("keeps capitalisation and inflection", () => {
    expect(applyDesktopWordRules("en", "Your phone's Settings")).toBe("Your computer's Settings");
    expect(applyDesktopWordRules("de", "Sprache deines Telefons")).toBe("Sprache deines Geräts");
    expect(applyDesktopWordRules("de", "auf diesem Handy")).toBe("auf diesem Gerät");
    expect(applyDesktopWordRules("ru", "НА ЭТОМ ТЕЛЕФОНЕ")).toBe("НА ЭТОМ КОМПЬЮТЕРЕ");
    expect(applyDesktopWordRules("uk", "з телефону")).toBe("з комп'ютера");
    expect(applyDesktopWordRules("uk", "на цьому телефоні")).toBe("на цьому комп'ютері");
    expect(applyDesktopWordRules("sv", "telefonens språk")).toBe("datorns språk");
    expect(applyDesktopWordRules("sv", "din telefon")).toBe("din dator");
    expect(applyDesktopWordRules("nb", "denne telefonen")).toBe("denne datamaskinen");
  });

  it("the forgotten-PIN help names the data folder, not a reinstall", () => {
    for (const language of LANGUAGES) {
      const message = DESKTOP_OVERRIDES[language]["modals.guard.lock.gate.forgotMessage"];
      expect(message).toContain("%APPDATA%\\BudgetArk");
      expect(message).toContain("~/.config/BudgetArk");
    }
  });
});
