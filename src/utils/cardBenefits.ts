/**
 * BudgetArk - Card Benefits engine
 * File: src/utils/cardBenefits.ts
 *
 * Answers "am I getting my money's worth from this card?" without the user
 * keeping a checklist. Three pure jobs:
 *
 *  1. planCardBenefitsSync - run on every bank sync over the RAW fetched
 *     transactions: recognise which linked accounts are catalog cards,
 *     record each statement credit the issuer posted, and learn the
 *     renewal month from the annual fee charge.
 *  2. summarizeCard - turn the recorded credits into "used / left / days
 *     left" per benefit plus the year's captured value against the fee.
 *  3. buildCardInsights - the advice: credits about to expire, credits
 *     the user keeps missing, and spending that should have earned a
 *     credit but did not.
 *
 * Everything here is pure and node-testable (no react-native or storage
 * imports); storage/cardBenefitsStorage.ts and the sync service are the
 * thin shells around it.
 *
 * Losses are counted conservatively on purpose: a period only counts as
 * "missed" when it started after tracking began, so the app never claims
 * the user wasted a credit it simply had no data for.
 */

import {
  CARD_PRODUCTS,
  downgradeOptionsFor,
  findCardProduct,
  type BenefitCadence,
  type CardBenefitDef,
  type CardProductDef,
} from "../data/cardBenefitsCatalog";
import { roundToCents } from "./money";

/* ─── Stored shapes ─── */

export interface TrackedCard {
  /** `auto:<accountKey>` for a recognised linked account, else caller-made. */
  id: string;
  productId: string;
  /**
   * The Debts-tab credit card this belongs to. The card's edit sheet is
   * where the user picks its type, so this is the usual anchor; it is
   * absent only for an account recognised during a bank sync that is not
   * linked to any card on the Debts tab.
   */
  debtId?: string;
  /** `<connectionId>:<externalAccountId>` of the linked account feeding it. */
  accountKey?: string;
  /** The linked account's display name, to tell two cards apart. */
  label?: string;
  /** Month (1-12) the annual fee posts. Unknown until seen or set. */
  anniversaryMonth?: number;
  /** A month the user set is never overwritten by detection. */
  anniversarySource?: "auto" | "manual";
  source: "auto" | "manual";
  /** `YYYY-MM-DD`: credits before this date were never visible to us. */
  trackedSince: string;
  /**
   * Set when the user removed a card that has a linked account. Kept so
   * the next sync does not recognise the same account and add it again.
   */
  removedAt?: string;
  /**
   * What the user says a perk with no fixed dollar value (a free night,
   * a companion fare) is worth to them, by benefit id. Only read for
   * benefits whose own amount is 0; lets such a card pay off on paper.
   */
  perkValues?: Record<string, number>;
  /**
   * Benefits whose statement credit has been detected on this card at
   * least once, i.e. the catalog's guessed wording is known to match this
   * issuer's real statements. Until a benefit is in here, a linked card
   * never counts it as missed - the miss may be ours, not the user's.
   * Kept on the card because usage records are pruned with age.
   */
  confirmedBenefits?: string[];
  /**
   * `YYYY-MM-DD` end of the card year whose "fee is coming" banner the
   * user dismissed. Compared with the current year's end, so the banner
   * comes back by itself for next year's fee.
   */
  feeNoticeDismissedFor?: string;
  /**
   * What this card was before its type was changed (a product change
   * keeps the account, so the card keeps its place). Benefit history
   * cannot carry over - the benefits are different - so the total the
   * old product gave back is kept here instead of being lost.
   */
  previous?: PreviousProduct[];
  /**
   * Statement wording the user confirmed as a benefit credit from the
   * Review Inbox, by benefit id. Same pattern rules as the catalog's.
   */
  learnedCredits?: Record<string, string[]>;
  /** Wording the user said is NOT a benefit credit. Wins over everything. */
  ignoredCredits?: string[];
  /**
   * Transaction keys of credits the user took back. Partner sync unions
   * detected credits from both phones; without this list a credit undone
   * here would come straight back from the partner's copy.
   */
  ignoredUsageIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PreviousProduct {
  productName: string;
  /** `YYYY-MM-DD` tracking began / the type was changed. */
  from: string;
  to: string;
  /** Everything recorded as given back while it was tracked. */
  captured: number;
  fee: number;
}

/** A sign-up bonus: spend `target` between `start` and `deadline`. */
export interface WelcomeBonus {
  target: number;
  start: string;
  deadline: string;
  /** Charges seen by the bank sync, per `YYYY-MM-DD`. */
  spendByDay?: Record<string, number>;
  /** The user's own figure; replaces the synced total while set. */
  manualSpent?: number;
}

/** Time-limited terms of one Debts-tab card (premium or not). */
export interface CardOffers {
  /** `YYYY-MM-DD` the 0% intro rate ends. */
  introAprEnd?: string;
  bonus?: WelcomeBonus;
  /** Notice keys the user dismissed (see utils/cardOffers). */
  dismissed?: string[];
}

/** A card deleted from the Debts tab whose insights were kept. */
export interface ClosedCard {
  debtId: string;
  name: string;
  closedAt: string;
}

export interface BenefitUsage {
  /** Bank transaction identity key, or `manual:<card>:<benefit>:<period>`. */
  id: string;
  cardId: string;
  benefitId: string;
  amount: number;
  /** `YYYY-MM-DD` the credit posted (or the day it was marked by hand). */
  date: string;
  source: "credit" | "manual";
}

export interface CardBenefitsState {
  cards: TrackedCard[];
  usage: BenefitUsage[];
  /**
   * Cards the user described by hand because they are not in the catalog:
   * same shape as a catalog product, id `custom:<debtId>`. Optional so
   * state written before this existed still reads.
   */
  customProducts?: CardProductDef[];
  /**
   * Interest charged on the user's cards (see utils/cardInterest.ts).
   * Typed structurally here so this module does not import that one.
   */
  interest?: {
    id: string;
    debtId: string;
    date: string;
    amount: number;
    source: "bank" | "manual";
  }[];
  /** Intro-rate end dates and welcome bonuses, by Debts-tab card id. */
  offers?: Record<string, CardOffers>;
  /**
   * Cards deleted from the Debts tab whose insights the user kept. Their
   * history stays readable but they are no longer summarised as active
   * cards (no verdict, fee warning or reminder for a card that is gone).
   */
  closedCards?: ClosedCard[];
  /**
   * When each shareable part last changed, for partner sync (see
   * utils/cardInsightsSync). Stamped by storage on every write; never
   * edited by hand and not part of a backup.
   */
  touched?: Record<string, string>;
}

export const CUSTOM_PRODUCT_PREFIX = "custom:";

export const isCustomProductId = (productId: string): boolean =>
  productId.startsWith(CUSTOM_PRODUCT_PREFIX);

/** A card's product: the user's own description first, else the catalog. */
export const resolveCardProduct = (
  state: Pick<CardBenefitsState, "customProducts">,
  productId: string
): CardProductDef | undefined =>
  isCustomProductId(productId)
    ? state.customProducts?.find((product) => product.id === productId)
    : findCardProduct(productId);

export const EMPTY_CARD_BENEFITS_STATE: CardBenefitsState = {
  cards: [],
  usage: [],
};

/* ─── Tunables ─── */

/** Usage older than this is dropped on sync (two years plus slack). */
export const USAGE_RETENTION_DAYS = 800;
/**
 * A credit posts a few days after the purchase that earned it. One landing
 * this early in a period is assumed to belong to the previous period when
 * that one still has room and this one is over its allowance.
 */
export const CREDIT_SPILL_DAYS = 7;
/** Spending newer than this may simply not have been credited yet. */
export const CREDIT_SETTLE_DAYS = 7;
export const EXPIRING_DAYS_MONTHLY = 10;
export const EXPIRING_DAYS_LONGER = 30;
export const RENEWAL_NOTICE_DAYS = 60;
export const MISSED_STREAK_MIN = 2;
export const MAX_INSIGHTS = 8;

const CADENCE_MONTHS: Record<BenefitCadence, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

const DAY_MS = 86_400_000;

/* ─── Text matching ─── */

/** A very short word must stand alone ("venture x", not "xxxx1234"). */
const standsAlone = (text: string, word: string): boolean => {
  let from = 0;
  for (;;) {
    const at = text.indexOf(word, from);
    if (at < 0) return false;
    const before = at === 0 ? "" : text[at - 1];
    const after = text[at + word.length] ?? "";
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true;
    from = at + 1;
  }
};

/**
 * `word` appears in `text` at the START of a word. A match in the middle
 * of a longer word is not one: "edit" must not be found inside "credit"
 * (that once filed every statement credit under The Edit), nor "card"
 * inside "mastercard". The end is left open so "doordash" still matches
 * "doordash*order". Used for short words only - see patternMatches.
 */
const startsWord = (text: string, word: string): boolean => {
  let from = 0;
  for (;;) {
    const at = text.indexOf(word, from);
    if (at < 0) return false;
    if (at === 0 || !/[a-z0-9]/.test(text[at - 1])) return true;
    from = at + 1;
  }
};

/**
 * Words this long are distinctive enough to match anywhere, which keeps
 * run-together bank text working ("SQDOORDASH", "DOORDASHCREDIT").
 * Shorter words ("edit", "card", "lyft", "resy") are the ones that turn
 * up inside other words, so they must start a word.
 */
const LOOSE_WORD_LENGTH = 6;

/** All space-separated words of `pattern` appear in `text` (lowercased). */
const patternMatches = (text: string, pattern: string): boolean => {
  const words = pattern.split(" ").filter(Boolean);
  return (
    words.length > 0 &&
    words.every((word) =>
      word.length <= 2
        ? standsAlone(text, word)
        : word.length < LOOSE_WORD_LENGTH
          ? startsWord(text, word)
          : text.includes(word)
    )
  );
};

export const matchesAnyPattern = (
  text: string,
  patterns: readonly string[] | undefined
): boolean => {
  if (!patterns || patterns.length === 0) return false;
  const lowered = text.toLowerCase();
  return patterns.some((pattern) => patternMatches(lowered, pattern));
};

/**
 * The catalog card a linked account is, judged from its names (the
 * provider's account name and, when linked, the Debts-tab name). Returns a
 * product only when exactly one fits: guessing between two would track the
 * wrong benefits, and the user can always pick by hand.
 */
export const detectCardProduct = (
  names: readonly string[],
  products: readonly CardProductDef[] = CARD_PRODUCTS
): CardProductDef | null => {
  const lowered = names
    .filter((name) => typeof name === "string" && name.trim().length > 0)
    .map((name) => name.toLowerCase());
  if (lowered.length === 0) return null;
  const matches = products.filter((product) => {
    const excluded = (product.nameExcludes ?? []).some((pattern) =>
      lowered.some((name) => patternMatches(name, pattern))
    );
    if (excluded) return false;
    return lowered.some((name) =>
      product.namePatterns.some((pattern) => patternMatches(name, pattern))
    );
  });
  return matches.length === 1 ? matches[0] : null;
};

/* ─── Dates and periods ─── */

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Local-time Date for a `YYYY-MM-DD` or full ISO string; null when bad. */
export const parseBenefitDate = (value: string): Date | null => {
  if (typeof value !== "string" || value.length === 0) return null;
  if (DATE_ONLY_RE.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    const parsed = new Date(y, m - 1, d);
    if (parsed.getMonth() !== m - 1 || parsed.getDate() !== d) return null;
    return parsed;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

export const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const validMonth = (month: number | undefined): month is number =>
  typeof month === "number" &&
  Number.isInteger(month) &&
  month >= 1 &&
  month <= 12;

export interface BenefitPeriod {
  /** `<start YYYY-MM>/<length in months>`. */
  key: string;
  /** First day of the period, local midnight. */
  start: Date;
  /** First day AFTER the period (exclusive). */
  end: Date;
}

const periodFromStart = (startAbsMonth: number, length: number): BenefitPeriod => {
  const year = Math.floor(startAbsMonth / 12);
  const month = startAbsMonth - year * 12;
  return {
    key: `${year}-${pad2(month + 1)}/${length}`,
    start: new Date(year, month, 1),
    end: new Date(year, month + length, 1),
  };
};

/**
 * The period of `benefit` that contains `date`. Calendar benefits count
 * from January; card-year benefits count from the renewal month once it is
 * known (and from January until then).
 */
export const benefitPeriodFor = (
  benefit: Pick<CardBenefitDef, "cadence" | "basis">,
  anniversaryMonth: number | undefined,
  date: Date
): BenefitPeriod => {
  const length = CADENCE_MONTHS[benefit.cadence];
  const offset =
    benefit.basis === "cardYear" && validMonth(anniversaryMonth)
      ? anniversaryMonth - 1
      : 0;
  const abs = date.getFullYear() * 12 + date.getMonth();
  const startAbs = Math.floor((abs - offset) / length) * length + offset;
  return periodFromStart(startAbs, length);
};

const previousPeriod = (period: BenefitPeriod): BenefitPeriod => {
  const length = Number(period.key.split("/")[1]);
  const startAbs = period.start.getFullYear() * 12 + period.start.getMonth();
  return periodFromStart(startAbs - length, length);
};

const nextPeriod = (period: BenefitPeriod): BenefitPeriod => {
  const length = Number(period.key.split("/")[1]);
  const startAbs = period.start.getFullYear() * 12 + period.start.getMonth();
  return periodFromStart(startAbs + length, length);
};

/** The allowance for one period, including a December top-up. */
export const benefitPeriodAmount = (
  benefit: Pick<CardBenefitDef, "amount" | "decemberExtra">,
  period: BenefitPeriod
): number => {
  if (!benefit.decemberExtra) return benefit.amount;
  const lastMonth = new Date(period.end.getFullYear(), period.end.getMonth() - 1, 1);
  const containsDecember =
    lastMonth.getMonth() === 11 &&
    period.start.getTime() <= lastMonth.getTime();
  return containsDecember
    ? roundToCents(benefit.amount + benefit.decemberExtra)
    : benefit.amount;
};

/** The card's own year containing `now` (calendar year if unknown). */
export const cardYearWindow = (
  anniversaryMonth: number | undefined,
  now: Date
): { start: Date; end: Date } =>
  benefitPeriodFor({ cadence: "annual", basis: "cardYear" }, anniversaryMonth, now);

/* ─── Usage → per-period totals ─── */

interface PeriodBucket {
  period: BenefitPeriod;
  credits: { amount: number; time: number; source: BenefitUsage["source"] }[];
  marked: boolean;
}

/**
 * Raw (uncapped) usage of one benefit per period key, with early-period
 * credits handed back to the previous period where they evidently belong
 * (see CREDIT_SPILL_DAYS).
 */
const bucketUsage = (
  card: TrackedCard,
  benefit: CardBenefitDef,
  usage: readonly BenefitUsage[]
): Map<string, PeriodBucket> => {
  const buckets = new Map<string, PeriodBucket>();
  const bucketFor = (period: BenefitPeriod): PeriodBucket => {
    const existing = buckets.get(period.key);
    if (existing) return existing;
    const created: PeriodBucket = { period, credits: [], marked: false };
    buckets.set(period.key, created);
    return created;
  };

  for (const record of usage) {
    if (record.cardId !== card.id || record.benefitId !== benefit.id) continue;
    const date = parseBenefitDate(record.date);
    if (!date) continue;
    const bucket = bucketFor(
      benefitPeriodFor(benefit, card.anniversaryMonth, date)
    );
    if (record.source === "manual") bucket.marked = true;
    bucket.credits.push({
      amount: record.amount,
      time: date.getTime(),
      source: record.source,
    });
  }

  const total = (bucket: PeriodBucket): number =>
    bucket.credits.reduce((sum, credit) => sum + credit.amount, 0);

  const ordered = Array.from(buckets.values()).sort(
    (a, b) => a.period.start.getTime() - b.period.start.getTime()
  );
  for (const bucket of ordered) {
    const allowance = benefitPeriodAmount(benefit, bucket.period);
    if (allowance <= 0 || total(bucket) <= allowance) continue;
    const spillBefore = bucket.period.start.getTime() + CREDIT_SPILL_DAYS * DAY_MS;
    const prev = previousPeriod(bucket.period);
    const prevAllowance = benefitPeriodAmount(benefit, prev);
    const early = bucket.credits
      .filter((credit) => credit.time < spillBefore)
      .sort((a, b) => a.time - b.time);
    for (const credit of early) {
      if (total(bucket) <= allowance) break;
      const prevBucket = bucketFor(prev);
      if (total(prevBucket) >= prevAllowance) break;
      bucket.credits.splice(bucket.credits.indexOf(credit), 1);
      prevBucket.credits.push(credit);
    }
  }
  return buckets;
};

/* ─── Summary ─── */

/** How many closed periods the detail view looks back over. */
export const BENEFIT_HISTORY_PERIODS = 6;

/**
 * How one closed period went. "missed" is only claimed where a credit
 * would have been seen had it posted; a hand-marked benefit that was not
 * marked is "unmarked", and anything outside what the app could have
 * watched is "unknown" rather than a guess.
 */
export type BenefitPeriodOutcome =
  | "used"
  | "partial"
  | "missed"
  | "unmarked"
  | "unknown";

export interface BenefitPeriodRecord {
  period: BenefitPeriod;
  allowance: number;
  /** Capped at the allowance. */
  used: number;
  outcome: BenefitPeriodOutcome;
}

/**
 * The figures behind one benefit row, for the expandable detail under it.
 * Derived on every summary; nothing here is stored.
 */
export interface BenefitDetail {
  /** What counted towards the current period, newest first. */
  credits: { amount: number; date: string; source: BenefitUsage["source"] }[];
  /** Allowance over the card's whole year (0 for an unvalued perk). */
  yearAllowance: number;
  /** Dollars of this benefit used so far this year. */
  yearUsed: number;
  /** Closed periods right before this one, newest first. */
  history: BenefitPeriodRecord[];
  /** `YYYY-MM-DD` of the most recent use ever recorded, if any. */
  lastUsed: string | null;
}

export interface BenefitStatus {
  benefit: CardBenefitDef;
  period: BenefitPeriod;
  /** This period's allowance (0 for a non-cash perk). */
  amount: number;
  /** Capped at the allowance. */
  used: number;
  remaining: number;
  /** Fully used, or - for a perk - marked as used. */
  done: boolean;
  /** Whole days left in the period, today included. */
  daysLeft: number;
  /** A hand-made mark exists for this period (tapping again removes it). */
  manualMarked: boolean;
  /** Closed periods in a row, right before this one, with nothing used. */
  missedStreak: number;
  /** Dollars those missed periods were worth. */
  missedStreakAmount: number;
  /** Qualifying spending was seen this period but no credit posted. */
  missedSpend: boolean;
  /**
   * A statement credit on a linked card that has never been detected, so
   * nothing is known about whether detection works for it yet.
   */
  unconfirmed: boolean;
  /** The benefit has no dollar value of its own (the user may set one). */
  isPerk: boolean;
  /** The user's own value for a perk; 0 when not set. */
  perkValue: number;
  detail: BenefitDetail;
}

export interface CardBenefitsSummary {
  card: TrackedCard;
  product: CardProductDef;
  benefits: BenefitStatus[];
  /** Start of the year the totals cover (card year when known). */
  yearStart: Date;
  yearEnd: Date;
  /** Dollars used so far this year. */
  captured: number;
  /** Dollars the card offers over the whole year. */
  available: number;
  /** Dollars in closed periods this year that went unused. */
  missed: number;
  /**
   * Dollars that can still be collected before the year ends: what is
   * left of every period that has not closed yet.
   */
  obtainable: number;
  fee: number;
  /** Days until the annual fee posts again; null when unknown. */
  renewsInDays: number | null;
  /** Fed by a linked account (credits are detected automatically). */
  linked: boolean;
}

/** One line of the user's own spending, for the "missed spend" check. */
export interface SpendLine {
  /** `YYYY-MM-DD` or ISO. */
  date: string;
  description: string;
}

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const daysBetween = (from: Date, to: Date): number =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);

export const summarizeCard = (
  card: TrackedCard,
  usage: readonly BenefitUsage[],
  spend: readonly SpendLine[],
  now: Date,
  product: CardProductDef | undefined = findCardProduct(card.productId)
): CardBenefitsSummary | null => {
  if (!product || card.removedAt) return null;

  const trackedSince = parseBenefitDate(card.trackedSince) ?? now;
  const year = cardYearWindow(card.anniversaryMonth, now);
  const settleCutoff = startOfDay(now).getTime() - CREDIT_SETTLE_DAYS * DAY_MS;

  let captured = 0;
  let available = 0;
  let missed = 0;
  let obtainable = 0;

  const benefits = product.benefits.map((listed): BenefitStatus => {
    // A perk the user has put a value on is treated as worth that much
    // per period from here on; everything below reads `benefit`.
    const isPerk = listed.amount <= 0;
    const stored = isPerk ? card.perkValues?.[listed.id] : undefined;
    const perkValue =
      typeof stored === "number" && Number.isFinite(stored) && stored > 0
        ? roundToCents(stored)
        : 0;
    const benefit: CardBenefitDef =
      perkValue > 0 ? { ...listed, amount: perkValue } : listed;
    const buckets = bucketUsage(card, benefit, usage);
    const usedIn = (period: BenefitPeriod): number => {
      const bucket = buckets.get(period.key);
      if (!bucket) return 0;
      // A valued perk is all-or-nothing: any mark means it was used, at
      // today's value (a mark made before the value was set carries 0).
      if (perkValue > 0) {
        return bucket.credits.length > 0
          ? benefitPeriodAmount(benefit, period)
          : 0;
      }
      const raw = bucket.credits.reduce((sum, c) => sum + c.amount, 0);
      return roundToCents(
        Math.min(Math.max(0, raw), benefitPeriodAmount(benefit, period))
      );
    };
    const unconfirmed =
      benefit.tracking === "statementCredit" &&
      Boolean(card.accountKey) &&
      !card.confirmedBenefits?.includes(benefit.id) &&
      !usage.some(
        (record) =>
          record.cardId === card.id &&
          record.benefitId === benefit.id &&
          record.source === "credit"
      );
    /** Closed, and wholly inside the time we have data for. */
    const countsAsMissable = (period: BenefitPeriod): boolean =>
      !unconfirmed &&
      benefit.tracking === "statementCredit" &&
      period.end.getTime() <= now.getTime() &&
      period.start.getTime() >= startOfDay(trackedSince).getTime();

    const current = benefitPeriodFor(benefit, card.anniversaryMonth, now);
    const amount = benefitPeriodAmount(benefit, current);
    const currentBucket = buckets.get(current.key);
    const used = usedIn(current);
    const remaining = roundToCents(Math.max(0, amount - used));
    const done =
      amount > 0
        ? remaining <= 0
        : (currentBucket?.credits.length ?? 0) > 0;

    // Year totals: every period that STARTS inside the card's year.
    let yearAllowance = 0;
    let yearUsed = 0;
    if (benefit.amount > 0) {
      let period = benefitPeriodFor(benefit, card.anniversaryMonth, year.start);
      if (period.start.getTime() < year.start.getTime()) {
        period = nextPeriod(period);
      }
      while (period.start.getTime() < year.end.getTime()) {
        const allowance = benefitPeriodAmount(benefit, period);
        const periodUsed = usedIn(period);
        available += allowance;
        captured += periodUsed;
        yearAllowance += allowance;
        yearUsed += periodUsed;
        if (period.end.getTime() > now.getTime()) {
          obtainable += Math.max(0, allowance - periodUsed);
        }
        if (countsAsMissable(period)) missed += allowance - periodUsed;
        period = nextPeriod(period);
      }
    }

    let missedStreak = 0;
    let missedStreakAmount = 0;
    if (benefit.amount > 0) {
      let period = previousPeriod(current);
      while (countsAsMissable(period) && usedIn(period) === 0) {
        missedStreak += 1;
        missedStreakAmount += benefitPeriodAmount(benefit, period);
        period = previousPeriod(period);
      }
    }

    const missedSpend =
      !unconfirmed &&
      benefit.tracking === "statementCredit" &&
      amount > 0 &&
      used === 0 &&
      spend.some((line) => {
        if (!matchesAnyPattern(line.description, benefit.merchantPatterns)) {
          return false;
        }
        const date = parseBenefitDate(line.date);
        if (!date) return false;
        const time = date.getTime();
        return time >= current.start.getTime() && time <= settleCutoff;
      });

    // The detail view's look back. It stops at the first period that
    // ended before tracking began and holds no record, so a card added
    // last month does not show a column of empty periods.
    const trackedFrom = startOfDay(trackedSince).getTime();
    const history: BenefitPeriodRecord[] = [];
    let past = previousPeriod(current);
    while (history.length < BENEFIT_HISTORY_PERIODS) {
      const bucket = buckets.get(past.key);
      const recorded = (bucket?.credits.length ?? 0) > 0;
      if (!recorded && past.end.getTime() <= trackedFrom) break;
      const allowance = benefitPeriodAmount(benefit, past);
      const pastUsed = usedIn(past);
      let outcome: BenefitPeriodOutcome;
      if (allowance <= 0) outcome = recorded ? "used" : "unmarked";
      else if (pastUsed >= allowance) outcome = "used";
      else if (pastUsed > 0) outcome = "partial";
      else if (benefit.tracking === "manual") outcome = "unmarked";
      else outcome = countsAsMissable(past) ? "missed" : "unknown";
      history.push({ period: past, allowance, used: pastUsed, outcome });
      past = previousPeriod(past);
    }

    let lastUsedTime = -Infinity;
    for (const record of usage) {
      if (record.cardId !== card.id || record.benefitId !== benefit.id) continue;
      const time = parseBenefitDate(record.date)?.getTime();
      if (time !== undefined && time > lastUsedTime) lastUsedTime = time;
    }

    const detail: BenefitDetail = {
      credits: (currentBucket?.credits ?? [])
        .slice()
        .sort((a, b) => b.time - a.time)
        .map((credit) => ({
          amount: credit.amount,
          date: toDateKey(new Date(credit.time)),
          source: credit.source,
        })),
      yearAllowance: roundToCents(yearAllowance),
      yearUsed: roundToCents(yearUsed),
      history,
      lastUsed: Number.isFinite(lastUsedTime)
        ? toDateKey(new Date(lastUsedTime))
        : null,
    };

    return {
      benefit,
      period: current,
      amount,
      used,
      remaining,
      done,
      detail,
      daysLeft: Math.max(0, daysBetween(now, current.end)),
      manualMarked: currentBucket?.marked ?? false,
      missedStreak,
      missedStreakAmount: roundToCents(missedStreakAmount),
      missedSpend,
      unconfirmed,
      isPerk,
      perkValue,
    };
  });

  return {
    card,
    product,
    benefits,
    yearStart: year.start,
    yearEnd: year.end,
    captured: roundToCents(captured),
    available: roundToCents(available),
    missed: roundToCents(missed),
    obtainable: roundToCents(obtainable),
    fee: product.annualFee,
    renewsInDays: validMonth(card.anniversaryMonth)
      ? Math.max(0, daysBetween(now, year.end))
      : null,
    linked: Boolean(card.accountKey),
  };
};

const isClosedDebt = (
  state: CardBenefitsState,
  debtId: string | undefined
): boolean =>
  debtId !== undefined &&
  (state.closedCards ?? []).some((closed) => closed.debtId === debtId);

export const summarizeCardBenefits = (
  state: CardBenefitsState,
  spend: readonly SpendLine[],
  now: Date
): CardBenefitsSummary[] =>
  state.cards
    .filter((card) => !isClosedDebt(state, card.debtId))
    .map((card) =>
      summarizeCard(
        card,
        state.usage,
        spend,
        now,
        resolveCardProduct(state, card.productId)
      )
    )
    .filter((summary): summary is CardBenefitsSummary => summary !== null);

/* ─── Insights ─── */

interface InsightBase {
  cardId: string;
  cardName: string;
}

export type CardInsight =
  /** Spending at a qualifying merchant, but the credit never posted. */
  | (InsightBase & {
      kind: "missedSpend";
      benefitId: string;
      benefitName: string;
      amount: number;
      daysLeft: number;
      enrollmentRequired: boolean;
    })
  /** Unused value whose period is about to close. */
  | (InsightBase & {
      kind: "expiring";
      benefitId: string;
      benefitName: string;
      amount: number;
      daysLeft: number;
    })
  /** The same credit left unused several periods running. */
  | (InsightBase & {
      kind: "streak";
      benefitId: string;
      benefitName: string;
      periods: number;
      lost: number;
    })
  /** The fee is coming up and the card has not paid for itself. */
  | (InsightBase & {
      kind: "renewal";
      daysLeft: number;
      captured: number;
      fee: number;
    })
  /** The card has already returned more than its fee this year. */
  | (InsightBase & { kind: "covered"; captured: number; fee: number });

const INSIGHT_ORDER: Record<CardInsight["kind"], number> = {
  missedSpend: 0,
  expiring: 1,
  renewal: 2,
  streak: 3,
  covered: 4,
};

/**
 * The advice list, most urgent first. One line per benefit at most: a
 * benefit with missed spending is not also listed as expiring.
 */
export const buildCardInsights = (
  summaries: readonly CardBenefitsSummary[]
): CardInsight[] => {
  const insights: CardInsight[] = [];

  for (const summary of summaries) {
    const base: InsightBase = {
      cardId: summary.card.id,
      cardName: summary.product.name,
    };

    for (const status of summary.benefits) {
      if (status.amount <= 0 || status.remaining <= 0) continue;
      const named = {
        ...base,
        benefitId: status.benefit.id,
        benefitName: status.benefit.name,
      };
      const window =
        status.benefit.cadence === "monthly"
          ? EXPIRING_DAYS_MONTHLY
          : EXPIRING_DAYS_LONGER;

      if (status.missedSpend) {
        insights.push({
          ...named,
          kind: "missedSpend",
          amount: status.remaining,
          daysLeft: status.daysLeft,
          enrollmentRequired: Boolean(status.benefit.enrollmentRequired),
        });
      } else if (status.daysLeft <= window) {
        insights.push({
          ...named,
          kind: "expiring",
          amount: status.remaining,
          daysLeft: status.daysLeft,
        });
      } else if (status.missedStreak >= MISSED_STREAK_MIN) {
        insights.push({
          ...named,
          kind: "streak",
          periods: status.missedStreak,
          lost: status.missedStreakAmount,
        });
      }
    }

    if (summary.fee > 0 && summary.available > 0) {
      if (summary.captured >= summary.fee) {
        insights.push({
          ...base,
          kind: "covered",
          captured: summary.captured,
          fee: summary.fee,
        });
      } else if (
        summary.renewsInDays !== null &&
        summary.renewsInDays <= RENEWAL_NOTICE_DAYS
      ) {
        insights.push({
          ...base,
          kind: "renewal",
          daysLeft: summary.renewsInDays,
          captured: summary.captured,
          fee: summary.fee,
        });
      }
    }
  }

  const urgency = (insight: CardInsight): number => {
    switch (insight.kind) {
      case "missedSpend":
      case "expiring":
      case "renewal":
        return insight.daysLeft;
      case "streak":
        return -insight.lost;
      case "covered":
        return 0;
    }
  };

  return insights
    .sort(
      (a, b) =>
        INSIGHT_ORDER[a.kind] - INSIGHT_ORDER[b.kind] ||
        urgency(a) - urgency(b) ||
        a.cardName.localeCompare(b.cardName)
    )
    .slice(0, MAX_INSIGHTS);
};

/** Dollars still usable right now across every card (current periods). */
export const totalRemainingNow = (
  summaries: readonly CardBenefitsSummary[]
): number =>
  roundToCents(
    summaries.reduce(
      (sum, summary) =>
        sum + summary.benefits.reduce((inner, s) => inner + s.remaining, 0),
      0
    )
  );

/* ─── Bank sync ─── */

/** A linked provider account, as the sync shell describes it. */
export interface BenefitAccountRef {
  /** `<connectionId>:<externalAccountId>`. */
  accountKey: string;
  externalAccountId: string;
  /** Provider account name first, then the linked debt's name if any. */
  names: readonly string[];
  /** The Debts-tab card this account is linked to, if any. */
  debtId?: string;
}

/** The slice of a fetched bank transaction this module reads. */
export interface BenefitTransaction {
  externalAccountId: string;
  postedAt: string;
  /** Signed: negative = a charge on the card, positive = a credit. */
  amount: number;
  description: string;
  pending: boolean;
  /** The transaction's stable identity key (ingest.identityKeyFor). */
  key: string;
}

/**
 * Which sign a CHARGE has on each account, learned from the batch.
 *
 * Providers disagree on card accounts: some report a purchase as a
 * negative amount, some as positive. Rather than trust one convention,
 * the batch decides: on a card, purchases far outnumber payments and
 * credits, so the sign most transactions share is the charge sign. With
 * too few rows, or no clear majority, it falls back to negative (the
 * convention the rest of the connections code documents).
 */
export const CHARGE_SIGN_MIN_ROWS = 8;
export const CHARGE_SIGN_MAJORITY = 0.7;

export const chargeSignByAccount = (
  transactions: readonly {
    externalAccountId: string;
    amount: number;
    pending: boolean;
  }[]
): Map<string, 1 | -1> => {
  const counts = new Map<string, { positive: number; negative: number }>();
  for (const tx of transactions) {
    if (tx.pending || !Number.isFinite(tx.amount) || tx.amount === 0) continue;
    const count = counts.get(tx.externalAccountId) ?? { positive: 0, negative: 0 };
    if (tx.amount > 0) count.positive += 1;
    else count.negative += 1;
    counts.set(tx.externalAccountId, count);
  }
  const signs = new Map<string, 1 | -1>();
  for (const [accountId, count] of counts) {
    const total = count.positive + count.negative;
    signs.set(
      accountId,
      total >= CHARGE_SIGN_MIN_ROWS && count.positive / total >= CHARGE_SIGN_MAJORITY
        ? 1
        : -1
    );
  }
  return signs;
};

export const ANNUAL_FEE_PATTERNS = ["annual membership fee", "annual fee"] as const;

/**
 * The benefit a credit's wording belongs to on this card. What the user
 * said in the Review Inbox outranks the catalog's guessed wording: text
 * they marked "not a benefit credit" never matches, and text they
 * assigned to a benefit matches that benefit (whatever its tracking).
 */
export const matchCreditBenefit = (
  card: Pick<TrackedCard, "learnedCredits" | "ignoredCredits">,
  product: CardProductDef,
  description: string
): CardBenefitDef | undefined => {
  if (matchesAnyPattern(description, card.ignoredCredits)) return undefined;
  for (const [benefitId, patterns] of Object.entries(card.learnedCredits ?? {})) {
    if (!matchesAnyPattern(description, patterns)) continue;
    const learned = product.benefits.find((benefit) => benefit.id === benefitId);
    if (learned) return learned;
  }
  return product.benefits.find(
    (candidate) =>
      candidate.tracking === "statementCredit" &&
      matchesAnyPattern(description, candidate.creditPatterns)
  );
};

/** Most words kept from a description when it is learned as a pattern. */
const LEARNED_PATTERN_WORDS = 5;

/**
 * A reusable pattern from one statement line: lower-cased words without
 * digits (reference numbers and dates change every time), longest-lived
 * first few only. Empty when nothing usable is left - then nothing is
 * learned and only the one transaction is affected.
 */
export const creditPatternFrom = (description: string): string =>
  description
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !/\d/.test(word))
    .slice(0, LEARNED_PATTERN_WORDS)
    .join(" ");

/**
 * The user said an inbox deposit is a benefit credit for `benefitId`.
 * Records it under the transaction's identity key (the id the sync uses,
 * so it is never counted twice) and learns the wording for next time.
 */
export const markInboxCredit = (
  state: CardBenefitsState,
  input: {
    cardId: string;
    benefitId: string;
    txKey: string;
    amount: number;
    /** `YYYY-MM-DD`. */
    date: string;
    description: string;
    nowISO: string;
  }
): CardBenefitsState => {
  const card = state.cards.find((candidate) => candidate.id === input.cardId);
  if (!card || !(input.amount > 0)) return state;
  const pattern = creditPatternFrom(input.description);
  const learned: Record<string, string[]> = {};
  for (const [benefitId, patterns] of Object.entries(card.learnedCredits ?? {})) {
    const rest = patterns.filter((existing) => existing !== pattern);
    if (rest.length > 0) learned[benefitId] = rest;
  }
  if (pattern) learned[input.benefitId] = [...(learned[input.benefitId] ?? []), pattern];
  return {
    ...state,
    cards: state.cards.map((candidate) =>
      candidate.id === card.id
        ? {
            ...candidate,
            learnedCredits: learned,
            ignoredCredits: (candidate.ignoredCredits ?? []).filter(
              (existing) => existing !== pattern
            ),
            ignoredUsageIds: (candidate.ignoredUsageIds ?? []).filter(
              (existing) => existing !== input.txKey
            ),
            confirmedBenefits: candidate.confirmedBenefits?.includes(input.benefitId)
              ? candidate.confirmedBenefits
              : [...(candidate.confirmedBenefits ?? []), input.benefitId],
            updatedAt: input.nowISO,
          }
        : candidate
    ),
    usage: [
      ...state.usage.filter((record) => record.id !== input.txKey),
      {
        id: input.txKey,
        cardId: card.id,
        benefitId: input.benefitId,
        amount: roundToCents(input.amount),
        date: input.date,
        source: "credit",
      },
    ],
  };
};

/**
 * The user said an inbox row labelled as a benefit credit is not one:
 * the recorded credit is taken back and the wording is never matched on
 * this card again.
 */
export const unmarkInboxCredit = (
  state: CardBenefitsState,
  input: { cardId: string; txKey: string; description: string; nowISO: string }
): CardBenefitsState => {
  const card = state.cards.find((candidate) => candidate.id === input.cardId);
  if (!card) return state;
  const pattern = creditPatternFrom(input.description);
  const learned: Record<string, string[]> = {};
  for (const [benefitId, patterns] of Object.entries(card.learnedCredits ?? {})) {
    const rest = patterns.filter((existing) => existing !== pattern);
    if (rest.length > 0) learned[benefitId] = rest;
  }
  return {
    ...state,
    cards: state.cards.map((candidate) =>
      candidate.id === card.id
        ? {
            ...candidate,
            learnedCredits: learned,
            ignoredCredits:
              pattern && !(candidate.ignoredCredits ?? []).includes(pattern)
                ? [...(candidate.ignoredCredits ?? []), pattern]
                : candidate.ignoredCredits,
            ignoredUsageIds: (candidate.ignoredUsageIds ?? []).includes(input.txKey)
              ? candidate.ignoredUsageIds
              : [...(candidate.ignoredUsageIds ?? []), input.txKey],
            updatedAt: input.nowISO,
          }
        : candidate
    ),
    usage: state.usage.filter((record) => record.id !== input.txKey),
  };
};

export const autoCardId = (accountKey: string): string => `auto:${accountKey}`;

/**
 * Id prefix of a record read from a statement file the user imported
 * (utils/cardStatementImport.ts), as opposed to one a bank sync found.
 */
export const STATEMENT_RECORD_PREFIX = "csv:";
export const isStatementRecordId = (id: string): boolean =>
  id.startsWith(STATEMENT_RECORD_PREFIX);

/**
 * A credit the user labelled by hand on a Review Inbox row that came
 * from a statement file. It has no bank identity key, so it is filed as
 * a statement record: a later bank sync that reports the same credit
 * replaces it, and the Card insights statement import treats it as
 * already counted (see planCardStatementImport).
 */
export const INBOX_STATEMENT_RECORD_PREFIX = `${STATEMENT_RECORD_PREFIX}inbox:`;
export const isInboxStatementRecordId = (id: string): boolean =>
  id.startsWith(INBOX_STATEMENT_RECORD_PREFIX);

/**
 * A statement file and a bank sync describe the same charge with
 * different ids, and their dates can differ by a day or two (transaction
 * date against posting date). Two records for the same thing and the
 * same amount this close together are taken to be one.
 */
export const STATEMENT_DUPLICATE_DAYS = 3;

export const sameChargeWindow = (dateA: string, dateB: string): boolean => {
  const a = parseBenefitDate(dateA);
  const b = parseBenefitDate(dateB);
  if (!a || !b) return false;
  return Math.abs(a.getTime() - b.getTime()) <= STATEMENT_DUPLICATE_DAYS * DAY_MS + DAY_MS / 2;
};

/**
 * One sync pass over one connection's fetched data. Pure: returns the next
 * state and whether anything changed (so the shell writes only then).
 *
 *  - A linked account that reads as exactly one catalog card, and has no
 *    card yet (a removed one counts), starts being tracked. An account
 *    linked to a Debts-tab card whose type was already picked by hand is
 *    attached to that card instead, so its credits start being detected.
 *  - Each POSTED credit on a tracked account that matches a benefit's
 *    credit patterns is recorded once, keyed by the transaction identity.
 *    Pending rows are skipped: their id can change when they post.
 *  - A charge that reads as the annual fee sets the renewal month unless
 *    the user set one by hand.
 *  - `trackedSince` moves back to the oldest transaction fetched for the
 *    account: a fetch returns everything since its start date, so that is
 *    how far back "no credit posted" is actually known.
 */
export const planCardBenefitsSync = (input: {
  state: CardBenefitsState;
  accounts: readonly BenefitAccountRef[];
  transactions: readonly BenefitTransaction[];
  nowISO: string;
}): { state: CardBenefitsState; changed: boolean } => {
  const now = parseBenefitDate(input.nowISO);
  if (!now) return { state: input.state, changed: false };
  const today = toDateKey(now);
  let changed = false;

  const earliestByAccount = new Map<string, string>();
  for (const tx of input.transactions) {
    const date = parseBenefitDate(tx.postedAt);
    if (!date || date.getTime() > now.getTime()) continue;
    const key = toDateKey(date);
    const current = earliestByAccount.get(tx.externalAccountId);
    if (!current || key < current) earliestByAccount.set(tx.externalAccountId, key);
  }

  const cards = input.state.cards.map((card) => ({ ...card }));

  for (const account of input.accounts) {
    const byAccount = cards.find((card) => card.accountKey === account.accountKey);
    if (byAccount) {
      // Keep the card pointed at whichever Debts-tab card the account feeds.
      if (account.debtId && byAccount.debtId !== account.debtId && !byAccount.removedAt) {
        byAccount.debtId = account.debtId;
        byAccount.updatedAt = input.nowISO;
        changed = true;
      }
      continue;
    }
    const byDebt = account.debtId
      ? cards.find((card) => card.debtId === account.debtId)
      : undefined;
    if (byDebt) {
      if (!byDebt.accountKey) {
        byDebt.accountKey = account.accountKey;
        byDebt.label = byDebt.label ?? account.names[0];
        byDebt.updatedAt = input.nowISO;
        changed = true;
      }
      continue;
    }
    const product = detectCardProduct(account.names);
    if (!product) continue;
    cards.push({
      id: autoCardId(account.accountKey),
      productId: product.id,
      debtId: account.debtId,
      accountKey: account.accountKey,
      label: account.names[0],
      source: "auto",
      trackedSince: earliestByAccount.get(account.externalAccountId) ?? today,
      createdAt: input.nowISO,
      updatedAt: input.nowISO,
    });
    changed = true;
  }

  const cardByExternalId = new Map<string, TrackedCard>();
  for (const account of input.accounts) {
    const card = cards.find(
      (c) => c.accountKey === account.accountKey && !c.removedAt
    );
    if (card) cardByExternalId.set(account.externalAccountId, card);
  }

  for (const [externalId, card] of cardByExternalId) {
    const earliest = earliestByAccount.get(externalId);
    if (earliest && earliest < card.trackedSince) {
      card.trackedSince = earliest;
      card.updatedAt = input.nowISO;
      changed = true;
    }
  }

  const knownUsage = new Set(input.state.usage.map((record) => record.id));
  const added: BenefitUsage[] = [];
  const chargeSigns = chargeSignByAccount(input.transactions);
  // Credits already read from an imported statement. When the bank now
  // reports the same one, the bank's record replaces it (one for one),
  // so importing a statement and then connecting the card never counts
  // a credit twice.
  const fromStatement = input.state.usage.filter((record) =>
    isStatementRecordId(record.id)
  );
  const superseded = new Set<string>();

  for (const tx of input.transactions) {
    if (tx.pending) continue;
    const card = cardByExternalId.get(tx.externalAccountId);
    if (!card) continue;
    const product = resolveCardProduct(input.state, card.productId);
    if (!product) continue;
    const date = parseBenefitDate(tx.postedAt);
    if (!date) continue;

    // `flow` is negative for a charge and positive for money back,
    // whichever way this provider signs card transactions.
    const flow =
      (chargeSigns.get(tx.externalAccountId) ?? -1) === -1 ? tx.amount : -tx.amount;
    if (flow < 0) {
      if (
        card.anniversarySource !== "manual" &&
        matchesAnyPattern(tx.description, ANNUAL_FEE_PATTERNS) &&
        Math.abs(tx.amount) >= product.annualFee * 0.5 &&
        card.anniversaryMonth !== date.getMonth() + 1
      ) {
        card.anniversaryMonth = date.getMonth() + 1;
        card.anniversarySource = "auto";
        card.updatedAt = input.nowISO;
        changed = true;
      }
      continue;
    }

    if (!(flow > 0) || knownUsage.has(tx.key)) continue;
    if (card.ignoredUsageIds?.includes(tx.key)) continue;
    const benefit = matchCreditBenefit(card, product, tx.description);
    if (!benefit) continue;
    if (!card.confirmedBenefits?.includes(benefit.id)) {
      card.confirmedBenefits = [...(card.confirmedBenefits ?? []), benefit.id];
    }
    knownUsage.add(tx.key);
    const amount = roundToCents(flow);
    const twin = fromStatement.find(
      (record) =>
        !superseded.has(record.id) &&
        record.cardId === card.id &&
        record.benefitId === benefit.id &&
        record.amount === amount &&
        sameChargeWindow(record.date, toDateKey(date))
    );
    if (twin) superseded.add(twin.id);
    added.push({
      id: tx.key,
      cardId: card.id,
      benefitId: benefit.id,
      amount,
      date: toDateKey(date),
      source: "credit",
    });
  }

  const cutoff = toDateKey(
    new Date(startOfDay(now).getTime() - USAGE_RETENTION_DAYS * DAY_MS)
  );
  const kept = input.state.usage.filter(
    (record) => record.date >= cutoff && !superseded.has(record.id)
  );
  if (added.length > 0 || kept.length !== input.state.usage.length) {
    changed = true;
  }

  return changed
    ? {
        state: { ...input.state, cards, usage: [...kept, ...added] },
        changed: true,
      }
    : { state: input.state, changed: false };
};

/* ─── User edits (pure) ─── */

/** One benefit as typed into the card's edit sheet. */
export interface CustomBenefitInput {
  /** Present when editing an existing benefit, so its history is kept. */
  id?: string;
  name: string;
  /** Dollars per period; 0 for a perk with no dollar value. */
  amount: number;
  cadence: BenefitCadence;
}

/**
 * What the card's edit sheet says about benefits. "catalog" is a card
 * picked from the list; "custom" is one the user described because it is
 * not listed (its benefits are marked by hand - there is no known
 * statement wording to detect them by).
 */
export type CardSetting =
  | { kind: "none" }
  | { kind: "catalog"; productId: string; anniversaryMonth?: number }
  | {
      kind: "custom";
      annualFee: number;
      benefits: CustomBenefitInput[];
      anniversaryMonth?: number;
    };

export const customProductIdFor = (debtId: string): string =>
  `${CUSTOM_PRODUCT_PREFIX}${debtId}`;

const cardForDebt = (
  state: CardBenefitsState,
  debtId: string,
  accountKey?: string
): TrackedCard | undefined =>
  state.cards.find((card) => card.debtId === debtId) ??
  (accountKey
    ? state.cards.find((card) => card.accountKey === accountKey)
    : undefined);

/**
 * Catalog cards matching what was typed, for the card-type search. Every
 * typed word must appear somewhere in the issuer, name or id; an empty
 * search lists everything.
 */
export const searchCardProducts = (
  query: string,
  products: readonly CardProductDef[] = CARD_PRODUCTS
): CardProductDef[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return products.filter((product) => {
    // The id carries the short issuer name people type ("amex", "boa").
    const haystack = `${product.issuer} ${product.name} ${product.id}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
};

/** One benefit row while it is being typed (amount is still text). */
export interface CustomBenefitDraft {
  /** Stable React key; not stored. */
  key: string;
  id?: string;
  name: string;
  amount: string;
  cadence: BenefitCadence;
}

/** The card-type part of the edit sheet while it is being edited. */
export interface CardTypeDraft {
  kind: CardSetting["kind"];
  productId?: string;
  annualFee: string;
  benefits: CustomBenefitDraft[];
  anniversaryMonth?: number;
}

export const EMPTY_CARD_TYPE_DRAFT: CardTypeDraft = {
  kind: "none",
  annualFee: "",
  benefits: [],
};

export const draftFromCardSetting = (setting: CardSetting): CardTypeDraft => {
  if (setting.kind === "catalog") {
    return {
      ...EMPTY_CARD_TYPE_DRAFT,
      kind: "catalog",
      productId: setting.productId,
      anniversaryMonth: setting.anniversaryMonth,
    };
  }
  if (setting.kind === "custom") {
    return {
      kind: "custom",
      annualFee: setting.annualFee > 0 ? String(setting.annualFee) : "",
      anniversaryMonth: setting.anniversaryMonth,
      benefits: setting.benefits.map((benefit, index) => ({
        key: benefit.id ?? `row${index}`,
        id: benefit.id,
        name: benefit.name,
        amount: benefit.amount > 0 ? String(benefit.amount) : "",
        cadence: benefit.cadence,
      })),
    };
  }
  return EMPTY_CARD_TYPE_DRAFT;
};

/**
 * What the draft saves as. Unnamed benefit rows are dropped, an amount
 * that does not parse counts as a perk with no dollar value, and a custom
 * card left with no fee and no benefits saves as "none" - there would be
 * nothing to show for it.
 */
export const cardSettingFromDraft = (
  draft: CardTypeDraft,
  parseAmount: (text: string) => number | null
): CardSetting => {
  if (draft.kind === "catalog" && draft.productId) {
    return {
      kind: "catalog",
      productId: draft.productId,
      anniversaryMonth: draft.anniversaryMonth,
    };
  }
  if (draft.kind !== "custom") return { kind: "none" };
  const amountOf = (text: string): number => {
    const parsed = parseAmount(text);
    return parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const benefits = draft.benefits
    .filter((benefit) => benefit.name.trim().length > 0)
    .map((benefit) => ({
      id: benefit.id,
      name: benefit.name.trim(),
      amount: amountOf(benefit.amount),
      cadence: benefit.cadence,
    }));
  const annualFee = amountOf(draft.annualFee);
  if (benefits.length === 0 && annualFee === 0) return { kind: "none" };
  return {
    kind: "custom",
    annualFee,
    benefits,
    anniversaryMonth: draft.anniversaryMonth,
  };
};

/** The setting to show when a card's edit sheet opens. */
export const cardSettingForDebt = (
  state: CardBenefitsState,
  debtId: string,
  accountKey?: string
): { setting: CardSetting; declined: boolean } => {
  const card = cardForDebt(state, debtId, accountKey);
  if (!card) return { setting: { kind: "none" }, declined: false };
  // A removal marker means the user said no: do not suggest it again.
  if (card.removedAt) return { setting: { kind: "none" }, declined: true };
  const product = resolveCardProduct(state, card.productId);
  if (!product) return { setting: { kind: "none" }, declined: false };
  if (isCustomProductId(product.id)) {
    return {
      declined: false,
      setting: {
        kind: "custom",
        annualFee: product.annualFee,
        anniversaryMonth: card.anniversaryMonth,
        benefits: product.benefits.map((benefit) => ({
          id: benefit.id,
          name: benefit.name,
          amount: benefit.amount,
          cadence: benefit.cadence,
        })),
      },
    };
  }
  return {
    declined: false,
    setting: {
      kind: "catalog",
      productId: product.id,
      anniversaryMonth: card.anniversaryMonth,
    },
  };
};

/**
 * Save the benefits setting from a card's edit sheet. Pure.
 *
 *  - "none" stops tracking. A card fed by a linked account leaves a
 *    removal marker so the next sync does not recognise it again.
 *  - Keeping the same card type keeps its history; switching type starts
 *    over (the old benefits no longer apply).
 *  - A custom card keeps the history of every benefit that is still in
 *    the list, matched by id, and forgets the ones that were removed.
 *  - The renewal month is only touched when the sheet's value differs,
 *    so a month learned from the annual fee is not relabelled as manual.
 */
export const applyCardSetting = (
  state: CardBenefitsState,
  input: {
    debtId: string;
    /** The card's name on the Debts tab (a custom card is named after it). */
    name: string;
    /** `<connectionId>:<externalAccountId>` of the account linked to it. */
    accountKey?: string;
    accountName?: string;
    setting: CardSetting;
    nowISO: string;
  }
): CardBenefitsState => {
  const { debtId, setting, nowISO } = input;
  const existing = cardForDebt(state, debtId, input.accountKey);
  const customId = customProductIdFor(debtId);
  const withoutCustom = (state.customProducts ?? []).filter(
    (product) => product.id !== customId
  );

  if (setting.kind === "none") {
    if (!existing || existing.removedAt) return state;
    const accountKey = input.accountKey ?? existing.accountKey;
    return {
      ...state,
      customProducts: withoutCustom,
      cards: state.cards.flatMap((card) => {
        if (card.id !== existing.id) return [card];
        return accountKey
          ? [{ ...card, debtId, accountKey, removedAt: nowISO, updatedAt: nowISO }]
          : [];
      }),
      usage: state.usage.filter((record) => record.cardId !== existing.id),
    };
  }

  const productId = setting.kind === "catalog" ? setting.productId : customId;
  const sameProduct =
    existing !== undefined &&
    !existing.removedAt &&
    existing.productId === productId;
  const now = parseBenefitDate(nowISO) ?? new Date();
  const month = validMonth(setting.anniversaryMonth)
    ? setting.anniversaryMonth
    : undefined;

  // A change of type on a live card: its benefit history cannot carry
  // over (different benefits), so what the old product gave back is kept
  // as a line of history instead of vanishing.
  const oldProduct =
    existing && !existing.removedAt && !sameProduct
      ? resolveCardProduct(state, existing.productId)
      : undefined;
  const previous: PreviousProduct[] | undefined =
    existing && oldProduct
      ? [
          ...(existing.previous ?? []),
          {
            productName: oldProduct.name,
            from: existing.trackedSince,
            to: toDateKey(now),
            captured: roundToCents(
              state.usage
                .filter((record) => record.cardId === existing.id)
                .reduce((sum, record) => sum + record.amount, 0)
            ),
            fee: oldProduct.annualFee,
          },
        ]
      : existing?.previous;

  const base: TrackedCard =
    sameProduct && existing
      ? existing
      : {
          id: existing?.id ?? `debt:${debtId}`,
          productId,
          source: "manual",
          trackedSince: toDateKey(now),
          previous,
          createdAt: nowISO,
          updatedAt: nowISO,
        };
  const monthChanged = base.anniversaryMonth !== month;
  const card: TrackedCard = {
    ...base,
    productId,
    debtId,
    accountKey: input.accountKey,
    label: input.accountName,
    anniversaryMonth: month,
    anniversarySource: monthChanged
      ? month === undefined
        ? undefined
        : "manual"
      : base.anniversarySource,
    removedAt: undefined,
    updatedAt: nowISO,
  };

  let customProducts = withoutCustom;
  let keptBenefitIds: Set<string> | null = null;
  if (setting.kind === "custom") {
    const benefits: CardBenefitDef[] = setting.benefits
      .filter((benefit) => benefit.name.trim().length > 0)
      .map((benefit, index) => ({
        id: benefit.id ?? `b${index}-${now.getTime().toString(36)}`,
        name: benefit.name.trim(),
        amount: roundToCents(Math.max(0, benefit.amount)),
        cadence: benefit.cadence,
        basis: "calendar",
        tracking: "manual",
      }));
    keptBenefitIds = new Set(benefits.map((benefit) => benefit.id));
    customProducts = [
      ...withoutCustom,
      {
        id: customId,
        issuer: "",
        name: input.name.trim(),
        annualFee: roundToCents(Math.max(0, setting.annualFee)),
        namePatterns: [],
        benefits,
      },
    ];
  }

  return {
    ...state,
    customProducts,
    // One card per bank account: a twin the sync created for the same
    // account is replaced by this one.
    cards: [
      ...state.cards.filter(
        (c) =>
          c.id !== card.id &&
          !(card.accountKey !== undefined && c.accountKey === card.accountKey)
      ),
      card,
    ],
    usage: state.usage.filter((record) => {
      if (
        record.cardId !== card.id &&
        state.cards.some(
          (c) =>
            c.id === record.cardId &&
            card.accountKey !== undefined &&
            c.accountKey === card.accountKey
        )
      ) {
        return false;
      }
      if (record.cardId !== card.id) return true;
      if (!sameProduct) return false;
      return keptBenefitIds ? keptBenefitIds.has(record.benefitId) : true;
    }),
  };
};

/**
 * Stop tracking a card and forget its usage. A card with a linked account
 * leaves a `removedAt` marker so the next sync does not add it back.
 */
export const removeTrackedCard = (
  state: CardBenefitsState,
  cardId: string,
  nowISO: string
): CardBenefitsState => {
  const removed = state.cards.find((card) => card.id === cardId);
  return {
    ...state,
    customProducts: (state.customProducts ?? []).filter(
      (product) => product.id !== removed?.productId
    ),
    cards: state.cards.flatMap((card) => {
      if (card.id !== cardId) return [card];
      return card.accountKey
        ? [{ ...card, removedAt: nowISO, updatedAt: nowISO }]
        : [];
    }),
    usage: state.usage.filter((record) => record.cardId !== cardId),
  };
};

/**
 * A bank connection was removed: its cards stay (with their history) but
 * stop claiming a linked account, so they read as hand-tracked. Returns
 * the same object when nothing pointed at the connection.
 */
export const unlinkCardsForConnection = (
  state: CardBenefitsState,
  connectionId: string,
  nowISO: string
): CardBenefitsState => {
  const prefix = `${connectionId}:`;
  if (!state.cards.some((card) => card.accountKey?.startsWith(prefix))) {
    return state;
  }
  return {
    ...state,
    cards: state.cards.flatMap((card) => {
      if (!card.accountKey?.startsWith(prefix)) return [card];
      // A removal marker only exists to block re-detection of that account.
      if (card.removedAt) return [];
      return [{ ...card, accountKey: undefined, updatedAt: nowISO }];
    }),
  };
};

/** Set (or clear, with undefined) the month the annual fee posts. */
export const setCardAnniversaryMonth = (
  state: CardBenefitsState,
  cardId: string,
  month: number | undefined,
  nowISO: string
): CardBenefitsState => ({
  ...state,
  cards: state.cards.map((card) =>
    card.id === cardId
      ? {
          ...card,
          anniversaryMonth: validMonth(month) ? month : undefined,
          anniversarySource: validMonth(month) ? "manual" : undefined,
          updatedAt: nowISO,
        }
      : card
  ),
});

export const manualUsageId = (
  cardId: string,
  benefitId: string,
  periodKey: string
): string => `manual:${cardId}:${benefitId}:${periodKey}`;

/**
 * Tap on a benefit: mark what is left of this period as used, or take a
 * previous hand-made mark back. Detected credits are never removed here.
 */
export const toggleManualUsage = (
  state: CardBenefitsState,
  status: BenefitStatus,
  cardId: string,
  now: Date
): CardBenefitsState => {
  const id = manualUsageId(cardId, status.benefit.id, status.period.key);
  if (state.usage.some((record) => record.id === id)) {
    return {
      ...state,
      usage: state.usage.filter((record) => record.id !== id),
    };
  }
  if (status.done) return state;
  return {
    ...state,
    usage: [
      ...state.usage,
      {
        id,
        cardId,
        benefitId: status.benefit.id,
        amount: status.remaining,
        date: toDateKey(now),
        source: "manual",
      },
    ],
  };
};

/**
 * The current-period picture for one card, for the thin bar on its
 * Debts-tab tile: how much of what can be used right now has been used.
 * Perks with no dollar value are left out (they would not move a bar).
 */
export const cardNowProgress = (
  summary: CardBenefitsSummary
): { total: number; used: number; remaining: number; percent: number } => {
  let total = 0;
  let used = 0;
  for (const status of summary.benefits) {
    total += status.amount;
    used += status.used;
  }
  total = roundToCents(total);
  used = roundToCents(Math.min(used, total));
  return {
    total,
    used,
    remaining: roundToCents(total - used),
    percent: total > 0 ? Math.round((used / total) * 100) : 0,
  };
};

/** The figures at the top of the card benefits dashboard. */
export const cardDashboardTotals = (
  summaries: readonly CardBenefitsSummary[]
): {
  remainingNow: number;
  captured: number;
  fees: number;
  missed: number;
  /** Share of the yearly fees earned back, 0-100 (0 when no fees). */
  percent: number;
} => {
  let captured = 0;
  let fees = 0;
  let missed = 0;
  for (const summary of summaries) {
    captured += summary.captured;
    fees += summary.fee;
    missed += summary.missed;
  }
  return {
    remainingNow: totalRemainingNow(summaries),
    captured: roundToCents(captured),
    fees: roundToCents(fees),
    missed: roundToCents(missed),
    percent: fees > 0 ? Math.min(100, Math.round((captured / fees) * 100)) : 0,
  };
};

/**
 * The plain answer to "is this card paying off?".
 *
 *  - ahead:    more has come back this year than the fee cost.
 *  - onTrack:  not there yet, but at the pace so far it will be by renewal.
 *  - canStill: the pace is short, but the credits still open this year
 *    are enough to cover the fee (a card whose big credit lands late in
 *    the year is this, not "behind").
 *  - behind:   even collecting every credit still open, the year ends
 *    short of the fee. A certainty, not a projection.
 *  - noFee:    nothing to earn back; whatever comes back is gain.
 *  - perksOnly: no dollar benefits to set against the fee.
 *  - tooEarly: under VERDICT_MIN_DAYS of tracking, so a pace would be a
 *    guess - the app says so instead of calling a new card "behind".
 *
 * The pace runs from the later of the year's start and the day tracking
 * began, because nothing before that day was recorded.
 */
export type CardVerdictKind =
  | "ahead"
  | "onTrack"
  | "canStill"
  | "behind"
  | "noFee"
  | "perksOnly"
  | "tooEarly";

export interface CardVerdict {
  kind: CardVerdictKind;
  /** Dollars back minus the fee (negative while the fee is not covered). */
  net: number;
  /** Dollars short even after every open credit is used ("behind" only). */
  shortfall: number;
}

export const VERDICT_MIN_DAYS = 30;

export const cardVerdict = (
  summary: CardBenefitsSummary,
  now: Date
): CardVerdict => {
  const net = roundToCents(summary.captured - summary.fee);
  const verdict = (kind: CardVerdictKind, shortfall = 0): CardVerdict => ({
    kind,
    net,
    shortfall: roundToCents(shortfall),
  });
  if (summary.available <= 0) return verdict("perksOnly");
  if (summary.fee <= 0) return verdict("noFee");
  if (summary.captured >= summary.fee) return verdict("ahead");

  const tracked = parseBenefitDate(summary.card.trackedSince);
  const start =
    tracked && tracked.getTime() > summary.yearStart.getTime()
      ? tracked
      : summary.yearStart;
  const elapsedDays = daysBetween(start, now);
  const totalDays = daysBetween(start, summary.yearEnd);
  const reachable = summary.captured + summary.obtainable;
  // A card first tracked partway through its year has credits we never
  // saw, so for its first month nothing is said either way.
  if (start !== summary.yearStart && elapsedDays < VERDICT_MIN_DAYS) {
    return verdict("tooEarly");
  }
  if (reachable < summary.fee) return verdict("behind", summary.fee - reachable);
  if (elapsedDays >= VERDICT_MIN_DAYS && totalDays > 0) {
    const projected = (summary.captured / elapsedDays) * totalDays;
    if (projected >= summary.fee) return verdict("onTrack");
  }
  return verdict("canStill");
};

/**
 * Set what a perk is worth to the user (0 or less clears it). Ignored
 * for an unknown card. Whether the benefit really is a perk is decided
 * where the value is read (summarizeCard), so a stale value on a benefit
 * that later gains a dollar amount is simply unused.
 */
export const setPerkValue = (
  state: CardBenefitsState,
  cardId: string,
  benefitId: string,
  value: number,
  nowISO: string
): CardBenefitsState => {
  if (!state.cards.some((card) => card.id === cardId)) return state;
  return {
    ...state,
    cards: state.cards.map((card) => {
      if (card.id !== cardId) return card;
      const perkValues = { ...(card.perkValues ?? {}) };
      if (Number.isFinite(value) && value > 0) {
        perkValues[benefitId] = roundToCents(value);
      } else {
        delete perkValues[benefitId];
      }
      return { ...card, perkValues, updatedAt: nowISO };
    }),
  };
};

/* ─── "The annual fee is coming" ─── */

/**
 * A card whose annual fee posts soon: the moment to decide whether to
 * keep, downgrade or close it. Raised RENEWAL_NOTICE_DAYS ahead, once the
 * renewal month is known, until dismissed for that card year.
 */
export interface FeeNotice {
  cardId: string;
  cardName: string;
  fee: number;
  daysLeft: number;
  captured: number;
  /** The card has already returned more than the fee this year. */
  paidOff: boolean;
  /** `YYYY-MM-DD` of the year end, the dismissal key. */
  yearEndKey: string;
  /** Lower-fee cards in the same family, when the catalog knows any. */
  downgradeTo: readonly string[];
}

export const feeNotices = (
  summaries: readonly CardBenefitsSummary[]
): FeeNotice[] =>
  summaries
    .filter(
      (summary) =>
        summary.fee > 0 &&
        summary.renewsInDays !== null &&
        summary.renewsInDays <= RENEWAL_NOTICE_DAYS &&
        summary.card.feeNoticeDismissedFor !== toDateKey(summary.yearEnd)
    )
    .map((summary) => ({
      cardId: summary.card.id,
      cardName: summary.product.name,
      fee: summary.fee,
      daysLeft: summary.renewsInDays ?? 0,
      captured: summary.captured,
      paidOff: summary.captured >= summary.fee,
      yearEndKey: toDateKey(summary.yearEnd),
      downgradeTo: downgradeOptionsFor(summary.product.id),
    }))
    .sort((a, b) => a.daysLeft - b.daysLeft);

export const dismissFeeNotice = (
  state: CardBenefitsState,
  cardId: string,
  yearEndKey: string,
  nowISO: string
): CardBenefitsState => ({
  ...state,
  cards: state.cards.map((card) =>
    card.id === cardId
      ? { ...card, feeNoticeDismissedFor: yearEndKey, updatedAt: nowISO }
      : card
  ),
});

/** Days before the fee posts that a reminder fires. */
export const FEE_REMINDER_DAYS = [45, 14] as const;

/**
 * Ceiling on scheduled fee reminders. iOS keeps only the 64 soonest
 * pending requests for the whole app, shared with check-ins, payments and
 * keep-alive (the MAX_SCHEDULED_* caps add up to 64). Four covers the next
 * two cards; later ones are planned again on every app open.
 */
export const MAX_SCHEDULED_FEE_REMINDERS = 4;

/**
 * When to remind about upcoming fees. One reminder per lead time per
 * card (one per day when cards share it), at 10:00 local, future dates
 * only, soonest first and capped at
 * MAX_SCHEDULED_FEE_REMINDERS. Carries no card name or amount: what is
 * shown on a lock screen is decided where it is scheduled, and that text
 * is generic.
 */
export const planFeeReminders = (
  summaries: readonly CardBenefitsSummary[],
  now: Date
): { identifier: string; fireDate: Date }[] => {
  // Keyed by fire day, not card: the request carries no card id, and two
  // cards renewing together would only send the same generic text twice.
  const byDay = new Map<string, Date>();
  for (const summary of summaries) {
    if (summary.fee <= 0 || summary.renewsInDays === null) continue;
    if (summary.card.feeNoticeDismissedFor === toDateKey(summary.yearEnd)) continue;
    for (const days of FEE_REMINDER_DAYS) {
      const fireDate = new Date(
        summary.yearEnd.getFullYear(),
        summary.yearEnd.getMonth(),
        summary.yearEnd.getDate() - days,
        10
      );
      if (fireDate.getTime() <= now.getTime()) continue;
      byDay.set(`budgetark-card-fee-${toDateKey(fireDate)}`, fireDate);
    }
  }
  return [...byDay]
    .map(([identifier, fireDate]) => ({ identifier, fireDate }))
    .sort((a, b) => a.fireDate.getTime() - b.fireDate.getTime())
    .slice(0, MAX_SCHEDULED_FEE_REMINDERS);
};
