/**
 * BudgetArk - Desktop Teller Connect policy tests
 * File: src/platform/__tests__/desktopTellerPolicy.test.ts
 */

import {
  isAllowedTellerPopup,
  isAllowedTellerWindowRequest,
  parseTellerConnectRequest,
} from "../desktopTellerPolicy";

describe("parseTellerConnectRequest", () => {
  it("returns a fresh copy of a valid request", () => {
    const input = { applicationId: "app_abc", environment: "development", extra: true };
    expect(parseTellerConnectRequest(input)).toEqual({
      applicationId: "app_abc",
      environment: "development",
    });
  });

  it("refuses anything malformed", () => {
    for (const input of [
      null,
      "app_abc",
      [],
      {},
      { applicationId: "app_abc" },
      { applicationId: "app abc", environment: "sandbox" },
      { applicationId: "app_abc", environment: "live" },
    ]) {
      expect(parseTellerConnectRequest(input)).toBeNull();
    }
  });
});

describe("Teller window requests", () => {
  it("allows encrypted and local loads", () => {
    for (const url of [
      "https://cdn.teller.io/connect/connect.js",
      "https://teller.io/connect",
      "wss://teller.io/socket",
      "data:text/html,hi",
      "blob:https://teller.io/1234",
      "about:blank",
    ]) {
      expect(isAllowedTellerWindowRequest(url)).toBe(true);
    }
  });

  it("refuses plain http, files, the app scheme and junk", () => {
    for (const url of [
      "http://teller.io/connect",
      "ws://teller.io/socket",
      "file:///etc/passwd",
      "budgetark://app/index.html",
      "javascript:alert(1)",
      "not a url",
    ]) {
      expect(isAllowedTellerWindowRequest(url)).toBe(false);
    }
  });

  it("allows https and blank pop-ups only", () => {
    expect(isAllowedTellerPopup("https://bank.example/login")).toBe(true);
    expect(isAllowedTellerPopup("about:blank")).toBe(true);
    for (const url of ["http://bank.example", "data:text/html,x", "budgetark://app/", "file:///x"]) {
      expect(isAllowedTellerPopup(url)).toBe(false);
    }
  });
});
