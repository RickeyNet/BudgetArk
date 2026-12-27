/** The Bridge's Build Your Ark card and the Keel "pay down debt" suggestion. */

import { DEFAULT_DEBT_MILESTONE_STEPS, type DebtMilestonePlan } from "../../types";
import { FIXTURE_TIME } from "../../__tests__/fixtures";
import { isArkUntouched, keelDebtSuggestion, summarizeArk } from "../arkProgress";
import { localizeUsdTarget } from "../currencyConversion";
import type { ComputedMilestone } from "../debtTrackerMath";

const makePlan = (over: Partial<DebtMilestonePlan> = {}, currency = "USD"): DebtMilestonePlan => ({
  currentStepKey: "keel",
  updatedAt: FIXTURE_TIME,
  steps: DEFAULT_DEBT_MILESTONE_STEPS.map((step) => ({
    ...step,
    targetAmount:
      step.targetAmount === undefined
        ? undefined
        : localizeUsdTarget(step.targetAmount, currency),
    isCompleted: false,
  })),
  ...over,
});

const compute = (plan: DebtMilestonePlan, progress: Record<string, number> = {}) =>
  plan.steps.map(
    (step): ComputedMilestone => ({
      ...step,
      progress: progress[step.key] ?? 0,
      metricLabel: "",
      nextAction: "",
    })
  );

describe("summarizeArk", () => {
  it("is null until the plan loads", () => {
    expect(summarizeArk(null, [])).toBeNull();
  });

  it("fills completed steps, and only the current one by its own progress", () => {
    const plan = makePlan({ currentStepKey: "hull" });
    plan.steps[0].isCompleted = true;
    const ark = summarizeArk(plan, compute(plan, { keel: 0.2, hull: 0.4, deck: 0.7 }));
    expect(ark).toMatchObject({ stepNumber: 2, totalSteps: 7, allComplete: false });
    expect(ark?.current.key).toBe("hull");
    expect(ark?.segments).toEqual([1, 0.4, 0, 0, 0, 0, 0]);
  });

  it("never draws a negative segment for a debt that grew", () => {
    const plan = makePlan({ currentStepKey: "hull" });
    expect(summarizeArk(plan, compute(plan, { hull: -0.3 }))?.segments[1]).toBe(0);
  });

  it("reports a finished Ark", () => {
    const plan = makePlan({ currentStepKey: "sail" });
    plan.steps.forEach((step) => (step.isCompleted = true));
    expect(summarizeArk(plan, compute(plan))?.allComplete).toBe(true);
  });
});

describe("isArkUntouched", () => {
  it("is true for a freshly seeded plan, in any currency", () => {
    expect(isArkUntouched(makePlan(), 0, "USD")).toBe(true);
    expect(isArkUntouched(makePlan({}, "SEK"), 0, "SEK")).toBe(true);
  });

  it("is false once anything was set, saved or finished", () => {
    expect(isArkUntouched(makePlan(), 50, "USD")).toBe(false);
    expect(isArkUntouched(makePlan({ currentStepKey: "hull" }), 0, "USD")).toBe(false);
    const target = makePlan();
    target.steps[0].targetAmount = 1500;
    expect(isArkUntouched(target, 0, "USD")).toBe(false);
    const done = makePlan();
    done.steps[3].isCompleted = true;
    expect(isArkUntouched(done, 0, "USD")).toBe(false);
  });
});

describe("keelDebtSuggestion", () => {
  it("suggests the part above 2,000 for debt", () => {
    expect(keelDebtSuggestion(5000, 9000, "USD")).toEqual({ suggestedMax: 2000, extra: 3000 });
  });

  it("never suggests more than is owed", () => {
    expect(keelDebtSuggestion(5000, 400, "USD")?.extra).toBe(400);
  });

  it("stays quiet at the suggested size, without debt, and on unreadable input", () => {
    expect(keelDebtSuggestion(2000, 9000, "USD")).toBeNull();
    expect(keelDebtSuggestion(5000, 0, "USD")).toBeNull();
    expect(keelDebtSuggestion(NaN, 9000, "USD")).toBeNull();
  });

  it("uses the user's currency, not a raw 2,000", () => {
    expect(keelDebtSuggestion(19000, 90000, "SEK")).toBeNull();
    expect(keelDebtSuggestion(20200, 90000, "SEK")).toEqual({ suggestedMax: 19200, extra: 1000 });
  });
});
