/**
 * BudgetArk - Confirm dialog tests
 * File: src/utils/__tests__/confirmDialog.test.ts
 *
 * The pure half of the app's one confirmation window: how a call becomes a
 * request, which button Back stands for, and that a request always goes to
 * the host mounted last (the topmost open sheet).
 */

import {
  MAX_CONFIRM_BUTTONS,
  backButtonOf,
  planConfirm,
  registerConfirmHost,
  resetConfirmHostsForTest,
  stacksButtons,
  topConfirmPresenter,
} from "../confirmDialog";

beforeEach(resetConfirmHostsForTest);

describe("planConfirm", () => {
  it("gives a call without buttons a single OK", () => {
    expect(planConfirm("Saved", "All good", undefined, "OK")).toEqual({
      title: "Saved",
      message: "All good",
      buttons: [{ text: "OK" }],
    });
    expect(planConfirm("Saved", "", [], "OK").buttons).toEqual([{ text: "OK" }]);
    expect(planConfirm("Saved", "", [], "OK").message).toBeUndefined();
  });

  it("keeps the caller's buttons, capped", () => {
    const buttons = ["a", "b", "c", "d"].map((text) => ({ text }));
    expect(planConfirm("T", "M", buttons, "OK").buttons).toHaveLength(MAX_CONFIRM_BUTTONS);
  });
});

describe("backButtonOf", () => {
  const request = (buttons: Parameters<typeof planConfirm>[2]) =>
    planConfirm("T", "M", buttons, "OK");

  it("is the cancel button, or the only button", () => {
    const cancel = { text: "Cancel", style: "cancel" as const };
    expect(backButtonOf(request([cancel, { text: "Delete", style: "destructive" }]))).toBe(cancel);
    expect(backButtonOf(request(undefined))?.text).toBe("OK");
  });

  it("never picks a side when there is no cancel", () => {
    expect(backButtonOf(request([{ text: "Merge" }, { text: "Replace" }]))).toBeUndefined();
  });
});

describe("stacksButtons", () => {
  it("stacks three, keeps two side by side", () => {
    const two = planConfirm("T", "M", [{ text: "a" }, { text: "b" }], "OK");
    const three = planConfirm("T", "M", [{ text: "a" }, { text: "b" }, { text: "c" }], "OK");
    expect(stacksButtons(two)).toBe(false);
    expect(stacksButtons(three)).toBe(true);
  });
});

describe("host registry", () => {
  it("has no presenter until a host mounts", () => {
    expect(topConfirmPresenter()).toBeUndefined();
  });

  it("targets the host mounted last and falls back when it unmounts", () => {
    const root = jest.fn();
    const sheet = jest.fn();
    const offRoot = registerConfirmHost(root);
    const offSheet = registerConfirmHost(sheet);
    expect(topConfirmPresenter()).toBe(sheet);
    offSheet();
    expect(topConfirmPresenter()).toBe(root);
    offSheet(); // unregistering twice is harmless
    expect(topConfirmPresenter()).toBe(root);
    offRoot();
    expect(topConfirmPresenter()).toBeUndefined();
  });

  it("an older host unmounting leaves the newer one on top", () => {
    const root = jest.fn();
    const sheet = jest.fn();
    const offRoot = registerConfirmHost(root);
    registerConfirmHost(sheet);
    offRoot();
    expect(topConfirmPresenter()).toBe(sheet);
  });
});
