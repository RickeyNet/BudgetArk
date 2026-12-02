import {
  firstRunHoldAfterOnboarding,
  isQuietForPrompts,
  releaseHoldForTour,
  releaseHoldOnResume,
} from "../firstRunHold";

describe("firstRunHoldAfterOnboarding", () => {
  it("holds for the walkthrough by default", () => {
    expect(firstRunHoldAfterOnboarding()).toBe("tour");
    expect(firstRunHoldAfterOnboarding({ guidedTour: true })).toBe("tour");
  });

  it("holds until the next resume when Build Your Ark owns the screen", () => {
    expect(firstRunHoldAfterOnboarding({ openArkSetup: true })).toBe("resume");
    expect(firstRunHoldAfterOnboarding({ openArkSetup: true, guidedTour: false })).toBe("resume");
  });

  it("does not hold when the walkthrough was declined", () => {
    expect(firstRunHoldAfterOnboarding({ guidedTour: false })).toBeNull();
  });
});

describe("releaseHoldForTour", () => {
  it("keeps the hold while the chain still has tabs to visit", () => {
    expect(releaseHoldForTour("tour", { guidedTourActive: true, tourVisible: false })).toBe("tour");
  });

  it("keeps the hold while the last tab's overlay is still up", () => {
    expect(releaseHoldForTour("tour", { guidedTourActive: false, tourVisible: true })).toBe("tour");
  });

  it("releases once the chain is done and no overlay is showing", () => {
    expect(releaseHoldForTour("tour", { guidedTourActive: false, tourVisible: false })).toBeNull();
  });

  it("never releases a resume hold", () => {
    expect(releaseHoldForTour("resume", { guidedTourActive: false, tourVisible: false })).toBe(
      "resume"
    );
  });
});

describe("releaseHoldOnResume", () => {
  it("ends any hold, capping an abandoned walkthrough", () => {
    expect(releaseHoldOnResume("tour")).toBeNull();
    expect(releaseHoldOnResume("resume")).toBeNull();
    expect(releaseHoldOnResume(null)).toBeNull();
  });
});

describe("isQuietForPrompts", () => {
  it("is quiet on a normal launch", () => {
    expect(isQuietForPrompts({ onboardingComplete: true, hold: null, tourVisible: false })).toBe(
      true
    );
  });

  it("is not quiet before onboarding is known or complete", () => {
    expect(isQuietForPrompts({ onboardingComplete: null, hold: null, tourVisible: false })).toBe(
      false
    );
    expect(isQuietForPrompts({ onboardingComplete: false, hold: null, tourVisible: false })).toBe(
      false
    );
  });

  it("is not quiet during a first-run hold", () => {
    expect(isQuietForPrompts({ onboardingComplete: true, hold: "tour", tourVisible: false })).toBe(
      false
    );
    expect(
      isQuietForPrompts({ onboardingComplete: true, hold: "resume", tourVisible: false })
    ).toBe(false);
  });

  it("is not quiet while any coachmark overlay is up (e.g. after an OTA reload mid-tour)", () => {
    expect(isQuietForPrompts({ onboardingComplete: true, hold: null, tourVisible: true })).toBe(
      false
    );
  });
});
