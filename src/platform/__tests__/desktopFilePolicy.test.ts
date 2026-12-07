/**
 * Desktop file policy: which document paths, contents, save names and
 * dialog filters the main process will accept from the UI.
 */
import {
  extensionsForMimeTypes,
  fileExtension,
  isSealedDocument,
  isStrictBase64,
  isValidDocumentPath,
  isValidExtensionList,
  mimeTypeForFileName,
  sanitizeSaveFileName,
} from "../desktopFilePolicy";

describe("isValidDocumentPath", () => {
  it("accepts the paths the app really uses", () => {
    expect(isValidDocumentPath(["autobackups"])).toBe(true);
    expect(isValidDocumentPath(["autobackups", "budgetark-auto-1765000000000.bak"])).toBe(true);
    expect(isValidDocumentPath(["attachments", "a1b2-c3d4.thumb.jpg.enc"])).toBe(true);
  });

  it("refuses traversal, separators, absolute paths and odd shapes", () => {
    for (const bad of [
      [],
      ["a", "b", "c"],
      [".."],
      ["autobackups", ".."],
      ["autobackups", "../x"],
      ["autobackups", "a/b"],
      ["autobackups", "a\\b"],
      ["/etc"],
      ["C:"],
      ["autobackups", ".hidden"],
      ["autobackups", "trailing."],
      ["autobackups", "a..b"],
      ["autobackups", ""],
      ["autobackups", "nul"],
      ["autobackups", "COM1.txt"],
      ["autobackups", "x".repeat(121)],
      ["autobackups", "sp ace"],
      ["autobackups", "null\u0000byte"],
      ["autobackups", 7],
      "autobackups",
      null,
      undefined,
    ]) {
      expect(isValidDocumentPath(bad)).toBe(false);
    }
  });
});

describe("isSealedDocument", () => {
  it("accepts only a V3 envelope", () => {
    expect(isSealedDocument("__ENCV3__:hmac.payload")).toBe(true);
    for (const bad of ["", "__ENCV3__:", '{"a":1}', "__ENCV2__:x", " __ENCV3__:x", null, 1]) {
      expect(isSealedDocument(bad)).toBe(false);
    }
  });
});

describe("sanitizeSaveFileName", () => {
  it("keeps an ordinary export name", () => {
    expect(sanitizeSaveFileName("budgetark-backup-2026-12-06-0930.json")).toBe(
      "budgetark-backup-2026-12-06-0930.json"
    );
  });

  it("never returns a folder, a hidden file, or a reserved name", () => {
    expect(sanitizeSaveFileName("../../.ssh/authorized_keys")).toBe("authorized_keys");
    expect(sanitizeSaveFileName("C:\\Windows\\win.ini")).toBe("win.ini");
    expect(sanitizeSaveFileName("/etc/passwd")).toBe("passwd");
    expect(sanitizeSaveFileName(".bashrc")).toBe("bashrc");
    expect(sanitizeSaveFileName("report.csv. ")).toBe("report.csv");
    expect(sanitizeSaveFileName('a<b>:"|?*.csv')).toBe("ab.csv");
    expect(sanitizeSaveFileName("line\nbreak.csv")).toBe("linebreak.csv");
    for (const bad of ["", "..", "/", "nul", "CON.txt", null, undefined, 3]) {
      expect(sanitizeSaveFileName(bad)).toBe("budgetark-export");
    }
    expect(sanitizeSaveFileName("x".repeat(500)).length).toBe(100);
  });
});

describe("dialog filters", () => {
  it("maps the picker MIME types the app asks for", () => {
    expect(extensionsForMimeTypes(["application/json", "text/plain"])).toEqual(["json", "txt"]);
    expect(
      extensionsForMimeTypes(["text/csv", "text/comma-separated-values", "text/plain"])
    ).toEqual(["csv", "txt"]);
    expect(
      extensionsForMimeTypes([
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-excel",
        "text/csv",
      ])
    ).toEqual(["xlsx", "xls", "csv"]);
  });

  it("falls back to no filter for a wildcard or an unknown type", () => {
    expect(extensionsForMimeTypes("*/*")).toEqual([]);
    expect(extensionsForMimeTypes(undefined)).toEqual([]);
    expect(extensionsForMimeTypes(["text/csv", "application/x-unknown"])).toEqual([]);
  });

  it("validates extension lists", () => {
    expect(isValidExtensionList([])).toBe(true);
    expect(isValidExtensionList(["csv", "xlsx"])).toBe(true);
    for (const bad of [["*"], ["CSV"], [".csv"], ["a/b"], [""], [1], "csv", null, Array(17).fill("csv")]) {
      expect(isValidExtensionList(bad)).toBe(false);
    }
  });

  it("reads extensions and MIME types from names", () => {
    expect(fileExtension("Statement.CSV")).toBe("csv");
    expect(fileExtension("noext")).toBe("");
    expect(fileExtension(".hidden")).toBe("");
    expect(fileExtension("trailing.")).toBe("");
    expect(mimeTypeForFileName("Statement.CSV")).toBe("text/csv");
    expect(mimeTypeForFileName("backup.txt")).toBe("text/plain");
    expect(mimeTypeForFileName("photo.heic")).toBeUndefined();
  });
});

describe("isStrictBase64", () => {
  it("accepts padded standard base64 only", () => {
    expect(isStrictBase64("")).toBe(true);
    expect(isStrictBase64("aGVsbG8=")).toBe(true);
    expect(isStrictBase64("aGVsbG8h")).toBe(true);
    for (const bad of ["aGVsbG8", "aGVs bG8=", "aGVsbG8-", "a===", "=aaa", null, 5]) {
      expect(isStrictBase64(bad)).toBe(false);
    }
  });
});
