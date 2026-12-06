/**
 * Desktop static file resolver: the app origin maps into the bundled web
 * build and nowhere else.
 */
import path from "path";
import {
  CONTENT_SECURITY_POLICY,
  isAppUrl,
  isSafeExternalUrl,
  resolveAppFile,
} from "../main/staticFiles";

const ROOT = path.resolve("/opt/budgetark/web-dist");

describe("resolveAppFile", () => {
  it("serves index.html for the root", () => {
    expect(resolveAppFile(ROOT, "app://budgetark/")).toEqual({
      filePath: path.join(ROOT, "index.html"),
      contentType: "text/html; charset=utf-8",
    });
  });

  it("serves bundled scripts and assets with their content type", () => {
    expect(
      resolveAppFile(ROOT, "app://budgetark/_expo/static/js/web/index-abc.js")
    ).toEqual({
      filePath: path.join(ROOT, "_expo", "static", "js", "web", "index-abc.js"),
      contentType: "text/javascript; charset=utf-8",
    });
    expect(resolveAppFile(ROOT, "app://budgetark/assets/a/icon.png?x=1")?.contentType).toBe(
      "image/png"
    );
  });

  it("refuses every traversal spelling", () => {
    for (const url of [
      "app://budgetark/../secret.json",
      "app://budgetark/..%2F..%2Fetc%2Fpasswd.json",
      "app://budgetark/%2e%2e/%2e%2e/home/user/x.json",
      "app://budgetark/assets/..%5C..%5Cx.json",
      "app://budgetark/assets/%00.png",
      "app://budgetark/%E0%A4%A.png",
    ]) {
      const resolved = resolveAppFile(ROOT, url);
      if (resolved !== null) {
        expect(resolved.filePath.startsWith(ROOT + path.sep)).toBe(true);
      }
    }
    expect(resolveAppFile(ROOT, "app://budgetark/..%2F..%2Fetc%2Fpasswd.json")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark/assets/..%5C..%5Cx.json")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark/assets/%00.png")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark/%E0%A4%A.png")).toBeNull();
  });

  it("refuses other hosts, other schemes and junk", () => {
    expect(resolveAppFile(ROOT, "app://evil/index.html")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark.evil.com/index.html")).toBeNull();
    expect(resolveAppFile(ROOT, "file:///etc/passwd")).toBeNull();
    expect(resolveAppFile(ROOT, "https://budgetark/index.html")).toBeNull();
    expect(resolveAppFile(ROOT, "not a url")).toBeNull();
  });

  it("refuses file types the app does not ship", () => {
    expect(resolveAppFile(ROOT, "app://budgetark/notes.txt")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark/keys/master.key")).toBeNull();
    expect(resolveAppFile(ROOT, "app://budgetark/noextension")).toBeNull();
  });
});

describe("isAppUrl", () => {
  it("accepts only the app's own scheme and host", () => {
    expect(isAppUrl("app://budgetark/")).toBe(true);
    expect(isAppUrl("app://budgetark/any/path?q#h")).toBe(true);
    expect(isAppUrl("app://other/")).toBe(false);
    expect(isAppUrl("app://user@budgetark/")).toBe(false);
    expect(isAppUrl("https://budgetark/")).toBe(false);
    expect(isAppUrl("about:blank")).toBe(false);
    expect(isAppUrl("")).toBe(false);
  });
});

describe("isSafeExternalUrl", () => {
  it("hands only https and mailto links to the OS", () => {
    expect(isSafeExternalUrl("https://example.com/help")).toBe(true);
    expect(isSafeExternalUrl("mailto:support@example.com?subject=Hi")).toBe(true);
    for (const url of [
      "http://example.com",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "smb://server/share",
      "app://budgetark/",
      "ms-settings:privacy",
      "nonsense",
    ]) {
      expect(isSafeExternalUrl(url)).toBe(false);
    }
  });
});

describe("CONTENT_SECURITY_POLICY", () => {
  it("allows no script but the bundle and no network from the page", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("connect-src 'self'");
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/https?:|\*/);
  });
});
