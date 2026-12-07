/**
 * BudgetArk - Teller Connect page tests
 * File: src/services/connections/__tests__/tellerConnectPage.test.ts
 *
 * The page and the message check are shared by the phone WebView and the
 * desktop window, and the check is what stands between a page message and
 * the secrets store - so it is pinned fail-closed here.
 */

import {
  buildTellerConnectHtml,
  isTellerApplicationId,
  isTellerEnvironment,
  parseTellerConnectMessage,
  readTellerConnectOutcome,
} from "../tellerConnectPage";

describe("parseTellerConnectMessage", () => {
  it("passes a success with two non-empty strings", () => {
    expect(
      parseTellerConnectMessage(
        JSON.stringify({ type: "success", accessToken: "token_abc", enrollmentId: "enr_123" })
      )
    ).toEqual({ type: "success", accessToken: "token_abc", enrollmentId: "enr_123" });
  });

  it("drops extra fields from a success", () => {
    expect(
      readTellerConnectOutcome({ type: "success", accessToken: "a", enrollmentId: "b", extra: 1 })
    ).toEqual({ type: "success", accessToken: "a", enrollmentId: "b" });
  });

  it("refuses a success missing or mistyping either credential", () => {
    for (const payload of [
      { type: "success", accessToken: "a" },
      { type: "success", enrollmentId: "b" },
      { type: "success", accessToken: "", enrollmentId: "b" },
      { type: "success", accessToken: { a: 1 }, enrollmentId: "b" },
      { type: "success", accessToken: "a", enrollmentId: 42 },
      { type: "success", accessToken: "a".repeat(513), enrollmentId: "b" },
    ]) {
      expect(parseTellerConnectMessage(JSON.stringify(payload))).toBeNull();
    }
  });

  it("reads exit and failure, capping the message", () => {
    expect(parseTellerConnectMessage('{"type":"exit"}')).toEqual({ type: "exit" });
    expect(parseTellerConnectMessage('{"type":"failure"}')).toEqual({ type: "failure" });
    expect(parseTellerConnectMessage('{"type":"failure","message":"  "}')).toEqual({
      type: "failure",
    });
    const long = parseTellerConnectMessage(
      JSON.stringify({ type: "failure", message: "x".repeat(1000) })
    );
    expect(long).toEqual({ type: "failure", message: "x".repeat(300) });
  });

  it("ignores anything else", () => {
    for (const raw of [undefined, 42, "", "not json", "null", "[]", '"success"', '{"type":"other"}']) {
      expect(parseTellerConnectMessage(raw)).toBeNull();
    }
    expect(parseTellerConnectMessage("x".repeat(5000))).toBeNull();
  });
});

describe("request checks", () => {
  it("accepts Teller-shaped application ids only", () => {
    expect(isTellerApplicationId("app_o1d2e3f4")).toBe(true);
    for (const bad of ["", "app id", 'app"</script>', "a".repeat(129), 7, null]) {
      expect(isTellerApplicationId(bad)).toBe(false);
    }
  });

  it("accepts the three environments only", () => {
    expect(["sandbox", "development", "production"].every(isTellerEnvironment)).toBe(true);
    expect(isTellerEnvironment("staging")).toBe(false);
    expect(isTellerEnvironment(undefined)).toBe(false);
  });
});

describe("buildTellerConnectHtml", () => {
  it("loads connect.js from Teller's CDN with the given id and environment", () => {
    const html = buildTellerConnectHtml("app_abc", "sandbox");
    expect(html).toContain('<script src="https://cdn.teller.io/connect/connect.js"></script>');
    expect(html).toContain('applicationId: "app_abc"');
    expect(html).toContain('environment: "sandbox"');
    expect(html).toContain("window.ReactNativeWebView.postMessage");
  });

  it("cannot be broken out of by a value", () => {
    const html = buildTellerConnectHtml("</script><script>alert(1)</script>", "sandbox");
    expect(html).not.toContain("</script><script>alert(1)");
  });
});
