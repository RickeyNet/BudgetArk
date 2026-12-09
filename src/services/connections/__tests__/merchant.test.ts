import {
  normalizeMerchant,
  matchMerchantRule,
  replanInboxForRules,
  selectAutoApprovable,
  renameForRule,
  currentMerchantKey,
  displayMerchantName,
} from "../merchant";
import { sanitizeTextInput } from "../../../utils/sanitize";
import type { MerchantRule, PendingTransaction } from "../../../types";

const rule = (merchantKey: string, category: string): MerchantRule => ({
  id: merchantKey,
  merchantKey,
  category,
  type: "expense",
  useCount: 0,
  createdAt: "2026-06-01",
  updatedAt: "2026-06-01",
});

const item = (
  id: string,
  merchant: string,
  suggestedCategory?: string,
): PendingTransaction => ({
  id,
  connectionId: "conn-1",
  externalAccountId: "acct-1",
  providerTxId: id,
  pending: false,
  postedAt: "2026-07-01",
  amount: -12.5,
  description: merchant,
  merchant,
  suggestedType: "expense",
  suggestedCategory,
  fetchedAt: "2026-07-01",
  updatedAt: "2026-07-01",
});

describe("normalizeMerchant", () => {
  it("uppercases and collapses whitespace", () => {
    expect(normalizeMerchant("  blue   bottle coffee ")).toBe(
      "BLUE BOTTLE COFFEE",
    );
  });

  it("drops store numbers, dates, and long reference ids", () => {
    expect(normalizeMerchant("COSTCO WHSE #1234 06/28")).toBe("COSTCO WHSE");
    expect(normalizeMerchant("AMZN Mktp US*RT4Y12ABC123")).toBe("AMZN MKTP US");
    expect(normalizeMerchant("SHELL 57442889001")).toBe("SHELL");
  });

  it("strips separator punctuation and control characters", () => {
    expect(normalizeMerchant("SQ *BLUE BOTTLE")).toBe("SQ BLUE BOTTLE");
    expect(normalizeMerchant("BAD\x00CHAR")).toBe("BADCHAR");
  });

  it("caps at 40 characters and handles no-identity descriptions", () => {
    expect(normalizeMerchant("A".repeat(60)).length).toBeLessThanOrEqual(40);
    expect(normalizeMerchant("#12345 06/28")).toBe("");
    expect(normalizeMerchant("")).toBe("");
  });
});

describe("normalizeMerchant, tightened key", () => {
  it("keeps long words and only drops long tokens that carry a digit", () => {
    expect(normalizeMerchant("ALBERTSONS #0412")).toBe("ALBERTSONS");
    expect(normalizeMerchant("PLAYSTATION NETWORK")).toBe("PLAYSTATION NETWORK");
    expect(normalizeMerchant("AMZN Mktp US*RT4Y12ABC123")).toBe("AMZN MKTP US");
  });

  it("gives every store of a chain the same key", () => {
    expect(normalizeMerchant("WM1234 SUPERCENTER")).toBe("WM SUPERCENTER");
    expect(normalizeMerchant("WM0877 SUPERCENTER")).toBe("WM SUPERCENTER");
    expect(normalizeMerchant("KROGER#551 FUEL")).toBe("KROGER FUEL");
    expect(normalizeMerchant("SUPER 1 FOODS 036780")).toBe("SUPER FOODS");
  });

  it("ignores percent signs and percent-encoding", () => {
    expect(normalizeMerchant("TST%2A%20TACO%20SHOP")).toBe("TST TACO SHOP");
    expect(normalizeMerchant("TACO % SHOP")).toBe("TACO SHOP");
  });

  it("is stable when run on its own keys", () => {
    for (const text of [
      "COSTCO WHSE #1234 06/28",
      "WM1234 SUPERCENTER",
      "TST%2A%20TACO%20SHOP",
      "PLAYSTATION NETWORK",
    ]) {
      const key = normalizeMerchant(text);
      expect(normalizeMerchant(key)).toBe(key);
    }
  });
});

describe("normalizeMerchant, city and state", () => {
  it("drops a trailing city and state so every store shares a key", () => {
    expect(normalizeMerchant("SHELL OIL 57442889001 SPOKANE WA")).toBe("SHELL OIL");
    expect(normalizeMerchant("SHELL OIL SEATTLE WA")).toBe("SHELL OIL");
    expect(normalizeMerchant("SUPER 1 FOODS #12 POST FALLS ID")).toBe("SUPER FOODS");
    expect(normalizeMerchant("SUPER 1 FOODS COEUR D'ALENE ID")).toBe("SUPER FOODS");
    expect(normalizeMerchant("SUPER 1 FOODS COEUR D ALENE ID US")).toBe("SUPER FOODS");
    expect(normalizeMerchant("TACO BELL SALT LAKE CITY UT")).toBe("TACO BELL");
    expect(normalizeMerchant("ARCH CAFE SAINT LOUIS MO")).toBe("ARCH CAFE");
  });

  it("accepts a city the bank cut short", () => {
    expect(normalizeMerchant("CHEVRON SAN FRANCISC CA")).toBe("CHEVRON");
    expect(normalizeMerchant("ARCO AMPM RANCHO CUCAMON CA")).toBe("ARCO AMPM");
    // Too short to be sure it is half a city: left alone.
    expect(normalizeMerchant("ARCO AMPM RANCHO CA")).toBe("ARCO AMPM RANCHO CA");
  });

  it("leaves the key alone when the words are not a place in that state", () => {
    expect(normalizeMerchant("PAYPAL EBAY CA")).toBe("PAYPAL EBAY CA");
    expect(normalizeMerchant("SMITH & CO")).toBe("SMITH & CO");
    expect(normalizeMerchant("SHELL OIL SPOKANE CA")).toBe("SHELL OIL SPOKANE CA");
    expect(normalizeMerchant("PAYPAL TRANSFER PA")).toBe("PAYPAL TRANSFER PA");
    // Never the whole name.
    expect(normalizeMerchant("SPOKANE WA")).toBe("SPOKANE WA");
  });

  it("lets a rule saved with a city match the chain's other stores", () => {
    const old = [rule("SHELL OIL SPOKANE WA", "Transportation")];
    expect(
      matchMerchantRule(normalizeMerchant("SHELL OIL SEATTLE WA"), old)?.category,
    ).toBe("Transportation");
  });

  it("keeps the city in the name that is shown", () => {
    expect(displayMerchantName("SHELL OIL 57442889001 SPOKANE WA")).toBe(
      "SHELL OIL SPOKANE WA",
    );
  });
});

describe("matchMerchantRule with keys from an older build", () => {
  it("matches a rule saved under a per-store key", () => {
    const old = [rule("WM1234 SUPERCENTER", "Grocery")];
    expect(matchMerchantRule(normalizeMerchant("WM0877 SUPERCENTER"), old)?.category).toBe(
      "Grocery",
    );
  });

  it("prefers the newest of several old rules that are now one merchant", () => {
    const old = [
      { ...rule("WM1234 SUPERCENTER", "Grocery"), updatedAt: "2026-06-01" },
      { ...rule("WM0877 SUPERCENTER", "Household"), updatedAt: "2026-08-01" },
    ];
    expect(matchMerchantRule("WM SUPERCENTER", old)?.category).toBe("Household");
    // A rule under the current key still beats both.
    expect(
      matchMerchantRule("WM SUPERCENTER", [...old, rule("WM SUPERCENTER", "Fun")])?.category,
    ).toBe("Fun");
  });

  it("matches a rule saved when long words were dropped", () => {
    const old = [rule("NETWORK", "Entertainment")];
    expect(matchMerchantRule("PLAYSTATION NETWORK", old)?.category).toBe("Entertainment");
    // ...but a rule under the full name does not catch another vendor.
    expect(
      matchMerchantRule("NORDSTROMRACK OUTLET", [rule("BLOOMINGDALES OUTLET", "Clothing")]),
    ).toBeUndefined();
  });

  it("matches a stale inbox key against a rule under the current key", () => {
    expect(
      matchMerchantRule("WM1234 SUPERCENTER", [rule("WM SUPERCENTER", "Grocery")])?.category,
    ).toBe("Grocery");
  });
});

describe("renameForRule", () => {
  it("remembers a real rename and ignores an untouched name", () => {
    expect(renameForRule("Costco", "COSTCO WHSE #1234")).toBe("Costco");
    expect(renameForRule("COSTCO WHSE #1234", "COSTCO WHSE #1234")).toBeUndefined();
    expect(renameForRule("  COSTCO WHSE #1234 ", "COSTCO WHSE #1234")).toBeUndefined();
    expect(renameForRule("", "COSTCO WHSE #1234")).toBeUndefined();
  });

  it("does not treat a control character in the bank text as a rename", () => {
    // The saved name went through sanitizeTextInput (control chars
    // stripped); the raw bank text didn't. Comparing raw vs sanitized used
    // to pin the bank's own text as a "rename" rule.
    const bankText = "COSTCOWHSE #1234";
    // What the inbox saves for an untouched name is the sanitized bank text.
    expect(renameForRule(sanitizeTextInput(bankText), bankText)).toBeUndefined();
    // A genuine edit on top of such text is still remembered.
    expect(renameForRule("Costco", bankText)).toBe("Costco");
  });
});

describe("displayMerchantName", () => {
  it("removes long digit runs but keeps short numbers in a name", () => {
    expect(displayMerchantName("SUPER 1 FOODS 036780")).toBe("SUPER 1 FOODS");
    expect(displayMerchantName("Super 1 Foods #12")).toBe("Super 1 Foods");
    expect(displayMerchantName("STORE036780 MOTEL 6")).toBe("STORE MOTEL 6");
    expect(displayMerchantName("FOREVER 21 0412")).toBe("FOREVER 21");
    expect(displayMerchantName("PHILLIPS 66 - 5512203")).toBe("PHILLIPS 66");
  });

  it("drops store numbers and dates, but not 24/7", () => {
    expect(displayMerchantName("COSTCO WHSE #1234 06/28")).toBe("COSTCO WHSE");
    expect(displayMerchantName("SHELL OIL 12-05-2026")).toBe("SHELL OIL");
    expect(displayMerchantName("24/7 FITNESS 00912")).toBe("24/7 FITNESS");
  });

  it("strips symbols and decodes percent-encoded text", () => {
    expect(displayMerchantName("SQ *BLUE BOTTLE COFFEE")).toBe("SQ BLUE BOTTLE COFFEE");
    expect(displayMerchantName("TST%2A%20TACO%20SHOP%20%231234")).toBe("TST TACO SHOP");
    expect(displayMerchantName("WAL%MART % 004417")).toBe("WAL MART");
    expect(displayMerchantName("50%DE OFF")).toBe("50 DE OFF");
  });

  it("keeps the symbols that belong to names", () => {
    expect(displayMerchantName("AT&T *PAYMENT 800123")).toBe("AT&T PAYMENT");
    expect(displayMerchantName("MCDONALD'S F12345")).toBe("MCDONALD'S F");
    expect(displayMerchantName("7-ELEVEN 36780")).toBe("7-ELEVEN");
    expect(displayMerchantName("BARNES & NOBLE #2211")).toBe("BARNES & NOBLE");
    expect(displayMerchantName("AMAZON.COM*AB12CD")).toBe("AMAZON.COM AB12CD");
    expect(displayMerchantName("DISNEY+ 8882345")).toBe("DISNEY+");
  });

  it("keeps listed vendor names whole", () => {
    expect(displayMerchantName("1-800-FLOWERS.COM 5551234")).toBe("1-800-FLOWERS.COM");
    expect(displayMerchantName("1800CONTACTS 004412")).toBe("1800CONTACTS");
    expect(displayMerchantName("MICROSOFT*365 MSBILL.INFO")).toBe("MICROSOFT 365 MSBILL.INFO");
    expect(displayMerchantName("Microsoft 365 #998877")).toBe("Microsoft 365");
    expect(displayMerchantName("STUDIO 360 SALON 04412")).toBe("STUDIO 360 SALON");
    expect(displayMerchantName("CAPITAL ONE 360 XFER 99812")).toBe("CAPITAL ONE 360 XFER");
    expect(displayMerchantName("FIDELITY 401K CONTRIB 123456")).toBe("FIDELITY 401K CONTRIB");
    expect(displayMerchantName("365 MARKET 888 4327635")).toBe("365 MARKET");
    expect(displayMerchantName("VANGUARD 401(K) 778812")).toBe("VANGUARD 401 K");
  });

  it("falls back to the bank text when nothing readable is left", () => {
    expect(displayMerchantName("036780")).toBe("036780");
    expect(displayMerchantName("  ")).toBe("");
  });
});

describe("displayMerchantName, bank direction and card prefixes", () => {
  it("drops Withdrawal / Deposit and how the card was used", () => {
    expect(displayMerchantName("Withdrawal SIG DEBIT CARD COSTCO WHSE #1234")).toBe(
      "COSTCO WHSE",
    );
    expect(displayMerchantName("Withdrawal Debit Card SIG DEBIT CARD Super 1 Foods")).toBe(
      "Super 1 Foods",
    );
    expect(displayMerchantName("WITHDRAWAL POS #004417 WAL-MART")).toBe("WAL-MART");
    expect(displayMerchantName("Deposit ACME CORP PAYROLL")).toBe("ACME CORP PAYROLL");
    expect(displayMerchantName("Deposit ACH GUSTO 6612345")).toBe("GUSTO");
    expect(displayMerchantName("Withdrawal ATM 1200 MAIN ST")).toBe("ATM MAIN ST");
  });

  it("drops a card prefix that has no direction word", () => {
    expect(displayMerchantName("DEBIT CARD PURCHASE - STARBUCKS 06/28")).toBe("STARBUCKS");
    expect(displayMerchantName("CHECKCARD 0628 TRADER JOE'S")).toBe("TRADER JOE'S");
    expect(displayMerchantName("PURCHASE AUTHORIZED ON 06/28 SHELL OIL")).toBe("SHELL OIL");
    expect(displayMerchantName("POS DEBIT MICROSOFT*365")).toBe("MICROSOFT 365");
  });

  it("never empties the name", () => {
    expect(displayMerchantName("Deposit")).toBe("Deposit");
    expect(displayMerchantName("Withdrawal")).toBe("Withdrawal");
    expect(displayMerchantName("Withdrawal Debit Card")).toBe("Debit Card");
    expect(displayMerchantName("DEBIT CARD")).toBe("DEBIT CARD");
    expect(displayMerchantName("POS 004417")).toBe("POS");
  });

  it("leaves names that only look like a prefix", () => {
    expect(displayMerchantName("PIN HIGH GOLF")).toBe("PIN HIGH GOLF");
    expect(displayMerchantName("CARD SHARK GAMES")).toBe("CARD SHARK GAMES");
    expect(displayMerchantName("POSTMATES 8812345")).toBe("POSTMATES");
    expect(displayMerchantName("DEPOSITPHOTOS INC")).toBe("DEPOSITPHOTOS INC");
  });

  it("still counts the tidied name as untouched for a rename rule", () => {
    const bank = "Withdrawal SIG DEBIT CARD COSTCO WHSE #1234";
    expect(renameForRule(displayMerchantName(bank), bank)).toBeUndefined();
  });
});

describe("displayMerchantName, ACH fields", () => {
  it("cuts the labelled fields after the name", () => {
    expect(
      displayMerchantName("Deposit ACH GUSTO TYPE: PAYROLL ID: 9138864001 CO: GUSTO"),
    ).toBe("GUSTO");
    expect(
      displayMerchantName("Withdrawal ACH VENMO TYPE: PAYMENT ID: 3264681992 CO: VENMO NAME: A B"),
    ).toBe("VENMO");
  });

  it("uses the CO: company when no name comes first", () => {
    expect(displayMerchantName("Deposit ACH TYPE: PAYROLL ID: 9138864001 CO: ACME CORP")).toBe(
      "ACME CORP",
    );
  });

  it("leaves text without those fields alone", () => {
    expect(displayMerchantName("SMITH & CO PLUMBING")).toBe("SMITH & CO PLUMBING");
    expect(displayMerchantName("Deposit ACH")).toBe("ACH");
  });
});

describe("normalizeMerchant, bank direction and card prefixes", () => {
  it("keys the vendor, not the prefix", () => {
    expect(normalizeMerchant("Withdrawal SIG DEBIT CARD COSTCO WHSE #1234")).toBe("COSTCO WHSE");
    expect(normalizeMerchant("Deposit ACH GUSTO 6612345")).toBe("GUSTO");
    expect(normalizeMerchant("Deposit")).toBe("DEPOSIT");
  });

  it("gives two long vendor names different keys", () => {
    const a = normalizeMerchant("Withdrawal SIG DEBIT CARD NORTHWEST FAMILY DENTAL");
    const b = normalizeMerchant("Withdrawal SIG DEBIT CARD NORTHWEST FAMILY PHARMACY");
    expect(a).not.toBe(b);
  });

  it("brings a key saved by an older build to the same form", () => {
    expect(currentMerchantKey("WITHDRAWAL SIG DEBIT CARD NETFLIX.COM")).toBe(
      normalizeMerchant("Withdrawal SIG DEBIT CARD NETFLIX.COM 8885551234"),
    );
    expect(currentMerchantKey(undefined)).toBe("");
  });

  it("still matches a rule saved under the old prefixed key", () => {
    const rule = {
      id: "r1",
      merchantKey: "WITHDRAWAL SIG DEBIT CARD COSTCO WHSE",
      updatedAt: "2026-01-01T00:00:00.000Z",
    } as MerchantRule;
    expect(
      matchMerchantRule(normalizeMerchant("Withdrawal SIG DEBIT CARD COSTCO WHSE #99"), [rule]),
    ).toBe(rule);
  });
});

describe("renameForRule with the tidied default", () => {
  it("treats the pre-filled display name as untouched", () => {
    const bank = "SUPER 1 FOODS #036780";
    expect(renameForRule(displayMerchantName(bank), bank)).toBeUndefined();
    expect(renameForRule("Groceries run", bank)).toBe("Groceries run");
  });
});

describe("matchMerchantRule", () => {
  const rules = [
    rule("COSTCO WHSE", "Grocery"),
    rule("COSTCO WHSE GAS", "Transportation"),
    rule("SHELL", "Transportation"),
  ];

  it("prefers an exact match over a prefix match", () => {
    expect(matchMerchantRule("COSTCO WHSE", rules)?.category).toBe("Grocery");
    expect(matchMerchantRule("COSTCO WHSE GAS", rules)?.category).toBe(
      "Transportation",
    );
  });

  it("falls back to the longest prefix relationship", () => {
    // Merchant extends a stored key
    expect(matchMerchantRule("COSTCO WHSE GAS STATION", rules)?.category).toBe(
      "Transportation",
    );
  });

  it("requires a minimum length before prefix matching", () => {
    // "SHELL" is 5 chars (< 6) so it can only match exactly.
    expect(matchMerchantRule("SHELL", rules)?.category).toBe("Transportation");
    expect(matchMerchantRule("SHELL OIL", rules)).toBeUndefined();
    expect(matchMerchantRule("SQ", [rule("SQUARE PAYMENTS", "Other")])).toBeUndefined();
  });

  it("returns undefined for an empty merchant or no rules", () => {
    expect(matchMerchantRule("", rules)).toBeUndefined();
    expect(matchMerchantRule("NOWHERE", [])).toBeUndefined();
  });
});

describe("replanInboxForRules", () => {
  const NOW = "2026-07-27T12:00:00.000Z";

  it("rewrites suggestions when a rule's category changed", () => {
    const items = [item("a", "COSTCO WHSE", "Grocery")];
    const plan = replanInboxForRules(items, [rule("COSTCO WHSE", "Shopping")], NOW);
    expect(plan.dismissIds).toEqual([]);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedCategory).toBe("Shopping");
    expect(plan.updatedItems[0].updatedAt).toBe(NOW);
  });

  it("leaves already-correct items untouched", () => {
    const items = [item("a", "COSTCO WHSE", "Grocery")];
    const plan = replanInboxForRules(items, [rule("COSTCO WHSE", "Grocery")], NOW);
    expect(plan.updatedItems).toEqual([]);
    expect(plan.dismissIds).toEqual([]);
  });

  it("dismisses items now covered by an ignore rule", () => {
    const ignore: MerchantRule = {
      ...rule("CHASE PAYMENT", "Other"),
      action: "ignore",
    };
    const items = [
      item("a", "CHASE PAYMENT"),
      item("b", "COSTCO WHSE", "Grocery"),
    ];
    const plan = replanInboxForRules(items, [ignore, rule("COSTCO WHSE", "Grocery")], NOW);
    expect(plan.dismissIds).toEqual(["a"]);
    expect(plan.updatedItems).toEqual([]);
  });

  it("clears suggestions when the matching rule was deleted", () => {
    const items = [item("a", "COSTCO WHSE", "Grocery")];
    const plan = replanInboxForRules(items, [], NOW);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedCategory).toBeUndefined();
  });

  it("rewrites the suggested name, business, and person when a rule gains them", () => {
    const items = [item("a", "COSTCO WHSE", "Grocery")];
    const withExtras: MerchantRule = {
      ...rule("COSTCO WHSE", "Grocery"),
      renameTo: "Costco",
      businessId: "biz-1",
      personId: "per-1",
    };
    const plan = replanInboxForRules(items, [withExtras], NOW);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedName).toBe("Costco");
    expect(plan.updatedItems[0].suggestedBusinessId).toBe("biz-1");
    expect(plan.updatedItems[0].suggestedPersonId).toBe("per-1");
  });

  it("clears a stale name/business/person and never tags a refund with an expense rule's", () => {
    const tagged: PendingTransaction = {
      ...item("a", "COSTCO WHSE", "Grocery"),
      suggestedName: "Costco",
      suggestedBusinessId: "biz-1",
      suggestedPersonId: "per-1",
    };
    const plan = replanInboxForRules([tagged], [rule("COSTCO WHSE", "Grocery")], NOW);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedName).toBeUndefined();
    expect(plan.updatedItems[0].suggestedBusinessId).toBeUndefined();
    expect(plan.updatedItems[0].suggestedPersonId).toBeUndefined();

    const income: PendingTransaction = {
      ...item("b", "COSTCO WHSE", "Grocery"),
      amount: 25,
      suggestedType: "income",
    };
    const incomePlan = replanInboxForRules(
      [income],
      [{ ...rule("COSTCO WHSE", "Grocery"), businessId: "biz-1", personId: "per-1" }],
      NOW,
    );
    expect(incomePlan.updatedItems).toEqual([]);
  });

  it("tags a deposit with the business of a matching income rule", () => {
    const deposit: PendingTransaction = {
      ...item("c", "ACME CLIENT", "Salary"),
      amount: 800,
      suggestedType: "income",
    };
    const plan = replanInboxForRules(
      [deposit],
      [{ ...rule("ACME CLIENT", "Salary"), type: "income", businessId: "biz-1" }],
      NOW,
    );
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedBusinessId).toBe("biz-1");
  });

  it("keeps the account-level person fallback when no rule names one", () => {
    const cardPerson = new Map([["acct-1", "per-card"]]);
    // Fresh item with the card person already applied: replan is a no-op.
    const applied: PendingTransaction = {
      ...item("a", "COSTCO WHSE", "Grocery"),
      suggestedPersonId: "per-card",
    };
    const plan = replanInboxForRules(
      [applied],
      [rule("COSTCO WHSE", "Grocery")],
      NOW,
      cardPerson,
    );
    expect(plan.updatedItems).toEqual([]);

    // A rule's person wins; deleting it falls back to the card person
    // instead of clearing.
    const rulePlan = replanInboxForRules(
      [applied],
      [{ ...rule("COSTCO WHSE", "Grocery"), personId: "per-rule" }],
      NOW,
      cardPerson,
    );
    expect(rulePlan.updatedItems[0].suggestedPersonId).toBe("per-rule");

    const deletedPlan = replanInboxForRules(
      [{ ...applied, suggestedPersonId: "per-rule" }],
      [],
      NOW,
      cardPerson,
    );
    expect(deletedPlan.updatedItems[0].suggestedPersonId).toBe("per-card");
  });

  it("suggests every person on a multi-person rule and clears a stale second person", () => {
    const family: MerchantRule = {
      ...rule("COSTCO WHSE", "Grocery"),
      personId: "per-a",
      personIds: ["per-a", "per-b"],
    };
    const plan = replanInboxForRules([item("a", "COSTCO WHSE", "Grocery")], [family], NOW);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedPersonId).toBe("per-a");
    expect(plan.updatedItems[0].suggestedPersonIds).toEqual(["per-a", "per-b"]);

    // Already carrying exactly those people: no rewrite.
    const applied: PendingTransaction = {
      ...item("b", "COSTCO WHSE", "Grocery"),
      suggestedPersonId: "per-a",
      suggestedPersonIds: ["per-a", "per-b"],
    };
    expect(replanInboxForRules([applied], [family], NOW).updatedItems).toEqual([]);

    // Rule trimmed to one person: the second is dropped from the item too.
    const solo = replanInboxForRules(
      [applied],
      [{ ...rule("COSTCO WHSE", "Grocery"), personId: "per-a" }],
      NOW,
    );
    expect(solo.updatedItems[0].suggestedPersonId).toBe("per-a");
    expect(solo.updatedItems[0].suggestedPersonIds).toBeUndefined();
  });

  it("never applies the account person fallback to income", () => {
    const income: PendingTransaction = {
      ...item("a", "PAYROLL"),
      amount: 1500,
      suggestedType: "income",
    };
    const plan = replanInboxForRules(
      [income],
      [],
      NOW,
      new Map([["acct-1", "per-card"]]),
    );
    expect(plan.updatedItems).toEqual([]);
  });

  it("hands an item to another matching rule after a deletion", () => {
    // "COSTCO WHSE GAS" rule deleted; the shorter "COSTCO WHSE" rule
    // still prefix-matches, exactly as a fresh ingest would.
    const items = [item("a", "COSTCO WHSE GAS", "Transportation")];
    const plan = replanInboxForRules(items, [rule("COSTCO WHSE", "Grocery")], NOW);
    expect(plan.updatedItems).toHaveLength(1);
    expect(plan.updatedItems[0].suggestedCategory).toBe("Grocery");
  });

  it("skips items without a merchant key", () => {
    const items = [item("a", "", undefined)];
    const plan = replanInboxForRules(items, [rule("COSTCO WHSE", "Grocery")], NOW);
    expect(plan.updatedItems).toEqual([]);
    expect(plan.dismissIds).toEqual([]);
  });

  it("suggests a rule's debt on expenses only, and clears a stale one", () => {
    const debtRule: MerchantRule = {
      ...rule("PAYMENT TO CHASE CARD", "Debt Payments"),
      debtId: "visa",
    };
    const gained = replanInboxForRules(
      [item("a", "PAYMENT TO CHASE CARD", "Debt Payments")],
      [debtRule],
      NOW,
    );
    expect(gained.updatedItems).toHaveLength(1);
    expect(gained.updatedItems[0].suggestedDebtId).toBe("visa");

    const income = replanInboxForRules(
      [{ ...item("in", "PAYMENT TO CHASE CARD", "Debt Payments"), amount: 40, suggestedType: "income" }],
      [debtRule],
      NOW,
    );
    expect(income.updatedItems).toEqual([]);

    const cleared = replanInboxForRules(
      [{ ...item("b", "PAYMENT TO CHASE CARD", "Debt Payments"), suggestedDebtId: "visa" }],
      [rule("PAYMENT TO CHASE CARD", "Debt Payments")],
      NOW,
    );
    expect(cleared.updatedItems).toHaveLength(1);
    expect(cleared.updatedItems[0].suggestedDebtId).toBeUndefined();
  });

  it("treats an approve rule like categorize (suggests, never dismisses)", () => {
    const approve: MerchantRule = {
      ...rule("COSTCO WHSE", "Grocery"),
      action: "approve",
    };
    const plan = replanInboxForRules([item("a", "COSTCO WHSE")], [approve], NOW);
    expect(plan.dismissIds).toEqual([]);
    expect(plan.updatedItems[0].suggestedCategory).toBe("Grocery");
  });
});

describe("selectAutoApprovable", () => {
  const approveRule: MerchantRule = {
    ...rule("COSTCO WHSE", "Grocery"),
    action: "approve",
  };

  it("selects posted items matched by an approve rule (prefix match included)", () => {
    const items = [
      item("a", "COSTCO WHSE"),
      item("b", "COSTCO WHSE GAS STATION"),
      item("c", "SHELL"),
    ];
    const result = selectAutoApprovable(items, [approveRule]);
    expect(result.map((r) => r.item.id)).toEqual(["a", "b"]);
    expect(result[0].rule.id).toBe(approveRule.id);
  });

  it("never selects pending, transfer-likely, duplicate-likely, or merchantless items", () => {
    const items = [
      { ...item("pending", "COSTCO WHSE"), pending: true },
      { ...item("transfer", "COSTCO WHSE"), transferLikely: true },
      { ...item("dup", "COSTCO WHSE"), duplicateLikely: true },
      item("blank", ""),
      item("ok", "COSTCO WHSE"),
    ];
    const result = selectAutoApprovable(items, [approveRule]);
    expect(result.map((r) => r.item.id)).toEqual(["ok"]);
  });

  it("lets a debt rule apply to transfer-likely rows, but never pending or duplicate-likely ones", () => {
    // Card payments match the transfer heuristic almost by definition; a
    // rule that logs them on a debt is the user's explicit "this is that
    // payment", so it still applies. The other guards stay.
    const debtRule: MerchantRule = {
      ...rule("PAYMENT TO CHASE CARD", "Debt Payments"),
      action: "approve",
      debtId: "visa",
    };
    const items = [
      { ...item("transfer", "PAYMENT TO CHASE CARD"), transferLikely: true },
      { ...item("pending", "PAYMENT TO CHASE CARD"), pending: true, transferLikely: true },
      { ...item("dup", "PAYMENT TO CHASE CARD"), duplicateLikely: true },
      item("plain", "PAYMENT TO CHASE CARD"),
    ];
    const result = selectAutoApprovable(items, [debtRule]);
    expect(result.map((r) => r.item.id)).toEqual(["transfer", "plain"]);
  });

  it("ignores categorize and ignore rules", () => {
    const items = [item("a", "COSTCO WHSE")];
    expect(selectAutoApprovable(items, [rule("COSTCO WHSE", "Grocery")])).toEqual([]);
    expect(
      selectAutoApprovable(items, [
        { ...rule("COSTCO WHSE", "Grocery"), action: "ignore" },
      ]),
    ).toEqual([]);
  });
});
