/**
 * Desktop document store: sealed-only, confined to its folder, atomic.
 * Runs against a real temp directory - the behaviour under test is the
 * filesystem behaviour.
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { DocumentStore } from "../main/documentStore";
import {
  InvalidDocumentPathError,
  UnsealedDocumentRefusedError,
} from "../../src/platform/desktopFilePolicy";

const SEALED = "__ENCV3__:abcdef.payload";
let base: string;
let root: string;
let store: DocumentStore;

beforeEach(() => {
  base = mkdtempSync(path.join(os.tmpdir(), "budgetark-docs-"));
  root = path.join(base, "documents");
  store = new DocumentStore(root);
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe("DocumentStore", () => {
  it("reports missing paths without creating anything", () => {
    expect(store.stat(["autobackups"])).toEqual({ kind: "missing", size: 0 });
    expect(store.stat(["autobackups", "a.bak"])).toEqual({ kind: "missing", size: 0 });
    expect(store.list(["autobackups"])).toEqual([]);
    expect(store.read(["autobackups", "a.bak"])).toBeNull();
    expect(() => store.remove(["autobackups", "a.bak"])).not.toThrow();
  });

  it("round-trips a sealed file, creating the folder owner-only", () => {
    store.write(["autobackups", "a.bak"], SEALED);
    expect(store.read(["autobackups", "a.bak"])).toBe(SEALED);
    expect(store.stat(["autobackups", "a.bak"])).toEqual({ kind: "file", size: SEALED.length });
    expect(store.stat(["autobackups"]).kind).toBe("directory");
    expect(store.list(["autobackups"])).toEqual([
      { name: "a.bak", isDirectory: false, size: SEALED.length },
    ]);
    if (process.platform !== "win32") {
      expect(statSync(path.join(root, "autobackups")).mode & 0o777).toBe(0o700);
      expect(statSync(path.join(root, "autobackups", "a.bak")).mode & 0o777).toBe(0o600);
    }
  });

  it("refuses unsealed content and leaves the previous file in place", () => {
    store.write(["autobackups", "a.bak"], SEALED);
    for (const bad of ['{"balance":5000}', "", "__ENCV3__:", "__ENCV2__:legacy", null, 42]) {
      expect(() => store.write(["autobackups", "a.bak"], bad)).toThrow(
        UnsealedDocumentRefusedError
      );
    }
    expect(store.read(["autobackups", "a.bak"])).toBe(SEALED);
    expect(readdirSync(path.join(root, "autobackups"))).toEqual(["a.bak"]);
  });

  it("refuses to write a bare top-level file", () => {
    expect(() => store.write(["loose"], SEALED)).toThrow(InvalidDocumentPathError);
  });

  it("refuses every path that could leave the folder", () => {
    writeFileSync(path.join(base, "outside.txt"), "secret");
    for (const bad of [
      [".."],
      ["..", "outside.txt"],
      ["autobackups", "../../outside.txt"],
      ["autobackups", "a/b"],
      [path.join(base, "outside.txt")],
      [],
      ["a", "b", "c"],
      "autobackups",
      null,
    ]) {
      expect(() => store.stat(bad)).toThrow(InvalidDocumentPathError);
      expect(() => store.read(bad)).toThrow(InvalidDocumentPathError);
      expect(() => store.list(bad)).toThrow(InvalidDocumentPathError);
      expect(() => store.write(bad, SEALED)).toThrow(InvalidDocumentPathError);
      expect(() => store.remove(bad)).toThrow(InvalidDocumentPathError);
      expect(() => store.makeDirectory(bad)).toThrow(InvalidDocumentPathError);
    }
    expect(readFileSync(path.join(base, "outside.txt"), "utf8")).toBe("secret");
  });

  it("does not follow a symlink planted inside the folder", () => {
    if (process.platform === "win32") return;
    writeFileSync(path.join(base, "outside.txt"), "secret");
    mkdirSync(path.join(root, "autobackups"), { recursive: true });
    symlinkSync(path.join(base, "outside.txt"), path.join(root, "autobackups", "link.bak"));
    expect(store.stat(["autobackups", "link.bak"]).kind).toBe("missing");
    expect(store.read(["autobackups", "link.bak"])).toBeNull();
    expect(store.list(["autobackups"])).toEqual([]);
    // Removing the link removes the link, not its target.
    store.remove(["autobackups", "link.bak"]);
    expect(readFileSync(path.join(base, "outside.txt"), "utf8")).toBe("secret");
  });

  it("replaces a symlink instead of writing through it", () => {
    if (process.platform === "win32") return;
    writeFileSync(path.join(base, "outside.txt"), "secret");
    mkdirSync(path.join(root, "autobackups"), { recursive: true });
    symlinkSync(path.join(base, "outside.txt"), path.join(root, "autobackups", "a.bak"));
    store.write(["autobackups", "a.bak"], SEALED);
    expect(readFileSync(path.join(base, "outside.txt"), "utf8")).toBe("secret");
    expect(store.read(["autobackups", "a.bak"])).toBe(SEALED);
  });

  it("hides temp files and foreign names from listings", () => {
    store.write(["autobackups", "a.bak"], SEALED);
    writeFileSync(path.join(root, "autobackups", "a.bak.abc123.tmp"), "partial");
    writeFileSync(path.join(root, "autobackups", ".DS_Store"), "x");
    mkdirSync(path.join(root, "autobackups", "nested"));
    expect(store.list(["autobackups"]).map((entry) => entry.name).sort()).toEqual([
      "a.bak",
      "nested",
    ]);
  });

  it("removes a file, and a folder with its contents", () => {
    store.write(["autobackups", "a.bak"], SEALED);
    store.write(["autobackups", "b.bak"], SEALED);
    store.remove(["autobackups", "a.bak"]);
    expect(store.list(["autobackups"]).map((entry) => entry.name)).toEqual(["b.bak"]);
    store.remove(["autobackups"]);
    expect(store.stat(["autobackups"]).kind).toBe("missing");
  });

  it("makeDirectory is idempotent", () => {
    store.makeDirectory(["attachments"]);
    store.makeDirectory(["attachments"]);
    expect(store.stat(["attachments"]).kind).toBe("directory");
  });
});
