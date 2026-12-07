/**
 * Desktop window policy: which message-box requests the main process will
 * show, and where screenshot blocking is a real capability.
 */
import {
  MAX_MESSAGE_BODY_LENGTH,
  MAX_MESSAGE_BUTTONS,
  MAX_MESSAGE_BUTTON_LENGTH,
  MAX_MESSAGE_TITLE_LENGTH,
  canBlockCapture,
  parseMessageRequest,
} from "../desktopWindowPolicy";

const valid = {
  title: "Delete this debt?",
  message: "This cannot be undone.",
  buttons: ["Cancel", "Delete"],
  cancelIndex: 0,
};

describe("parseMessageRequest", () => {
  it("accepts a normal confirmation and returns a fresh copy", () => {
    const parsed = parseMessageRequest(valid);
    expect(parsed).toEqual(valid);
    expect(parsed?.buttons).not.toBe(valid.buttons);
  });

  it("accepts an empty title or body and no cancel button", () => {
    expect(
      parseMessageRequest({ title: "", message: "", buttons: ["OK"], cancelIndex: -1 })
    ).not.toBeNull();
  });

  it("drops fields it does not know", () => {
    const parsed = parseMessageRequest({ ...valid, type: "error", icon: "/etc/passwd" });
    expect(Object.keys(parsed ?? {}).sort()).toEqual(
      ["buttons", "cancelIndex", "message", "title"]
    );
  });

  it("refuses anything that is not the expected shape", () => {
    for (const bad of [
      null,
      undefined,
      "Delete?",
      42,
      [],
      { ...valid, title: 7 },
      { ...valid, message: null },
      { ...valid, message: ["a"] },
      { ...valid, buttons: "OK" },
      { ...valid, buttons: [] },
      { ...valid, buttons: ["OK", 3] },
      { ...valid, buttons: ["OK", ""] },
      { ...valid, cancelIndex: "0" },
      { ...valid, cancelIndex: 0.5 },
      { ...valid, cancelIndex: -2 },
      { ...valid, cancelIndex: 2 },
      { ...valid, cancelIndex: Number.NaN },
    ]) {
      expect(parseMessageRequest(bad)).toBeNull();
    }
  });

  it("refuses oversized text and too many buttons", () => {
    expect(
      parseMessageRequest({ ...valid, title: "x".repeat(MAX_MESSAGE_TITLE_LENGTH + 1) })
    ).toBeNull();
    expect(
      parseMessageRequest({ ...valid, message: "x".repeat(MAX_MESSAGE_BODY_LENGTH + 1) })
    ).toBeNull();
    expect(
      parseMessageRequest({
        ...valid,
        buttons: ["x".repeat(MAX_MESSAGE_BUTTON_LENGTH + 1)],
        cancelIndex: -1,
      })
    ).toBeNull();
    expect(
      parseMessageRequest({
        ...valid,
        buttons: Array.from({ length: MAX_MESSAGE_BUTTONS + 1 }, (_, i) => `b${i}`),
      })
    ).toBeNull();
    expect(
      parseMessageRequest({
        ...valid,
        buttons: Array.from({ length: MAX_MESSAGE_BUTTONS }, (_, i) => `b${i}`),
      })
    ).not.toBeNull();
  });
});

describe("canBlockCapture", () => {
  it("is true only where the OS enforces it", () => {
    expect(canBlockCapture("win32")).toBe(true);
    expect(canBlockCapture("darwin")).toBe(true);
    expect(canBlockCapture("linux")).toBe(false);
    expect(canBlockCapture("freebsd")).toBe(false);
    expect(canBlockCapture("")).toBe(false);
  });
});
