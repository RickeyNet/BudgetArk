/**
 * Desktop stand-ins for expo-file-system, expo-sharing and
 * expo-document-picker: exports stay in memory until Save As, the private
 * documents folder goes through the bridge, and nothing is persisted when
 * there is no bridge (plain browser tab).
 */
import type {
  DesktopBridge,
  DesktopDocumentEntry,
  DesktopDocumentStat,
} from "../../desktopBridge";
import { Directory, File, Paths, readMemoryFile, registerPickedFile } from "../fileSystem";
import * as Sharing from "../sharing";
import * as DocumentPicker from "../documentPicker";

type Globals = { budgetarkDesktop?: unknown };
const globals = globalThis as Globals;

/** In-memory fake of the main-process document store, with call log. */
const makeBridge = () => {
  const disk = new Map<string, string>();
  const dirs = new Set<string>();
  const calls: string[] = [];
  const saved: { suggestedName: string; base64: string }[] = [];
  let nextOpen: { name: string; size: number; base64: string } | null = null;
  const key = (path: readonly string[]): string => path.join("/");
  const bridge: DesktopBridge = {
    bridgeVersion: 1,
    platform: "linux",
    storage: {} as DesktopBridge["storage"],
    keyStore: {} as DesktopBridge["keyStore"],
    net: {} as DesktopBridge["net"],
    window: {} as DesktopBridge["window"],
    teller: {} as DesktopBridge["teller"],
    sync: {} as DesktopBridge["sync"],
    documents: {
      stat: (path): DesktopDocumentStat => {
        calls.push(`stat:${key(path)}`);
        if (disk.has(key(path))) return { kind: "file", size: disk.get(key(path))!.length };
        if (dirs.has(key(path))) return { kind: "directory", size: 0 };
        return { kind: "missing", size: 0 };
      },
      list: (path): DesktopDocumentEntry[] =>
        [...disk.keys()]
          .filter((name) => name.startsWith(`${key(path)}/`))
          .map((name) => ({
            name: name.slice(key(path).length + 1),
            isDirectory: false,
            size: disk.get(name)!.length,
          })),
      makeDirectory: (path) => void dirs.add(key(path)),
      read: (path) => disk.get(key(path)) ?? null,
      write: (path, value) => {
        calls.push(`write:${key(path)}`);
        if (!value.startsWith("__ENCV3__:")) throw new Error("Document request refused");
        dirs.add(path[0]);
        disk.set(key(path), value);
      },
      remove: (path) => {
        for (const name of [...disk.keys()]) {
          if (name === key(path) || name.startsWith(`${key(path)}/`)) disk.delete(name);
        }
        dirs.delete(key(path));
      },
    },
    files: {
      save: async (request) => {
        saved.push(request);
        return { saved: true };
      },
      open: async (request) => {
        calls.push(`open:${request.extensions.join(",")}`);
        return nextOpen;
      },
    },
  };
  return {
    bridge,
    disk,
    calls,
    saved,
    setNextOpen: (file: typeof nextOpen) => {
      nextOpen = file;
    },
  };
};

afterEach(() => {
  delete globals.budgetarkDesktop;
  Paths.cache.delete();
  Paths.cache.create();
});

describe("Paths.cache (memory)", () => {
  it("round-trips utf8 text, including non-ASCII", async () => {
    const file = new File(Paths.cache, "export.json");
    expect(file.exists).toBe(false);
    file.create({ overwrite: true });
    expect(file.exists).toBe(true);
    file.write('{"payee":"Café Zoë ☕","amount":12.5}', { encoding: "utf8" });
    expect(await file.text()).toBe('{"payee":"Café Zoë ☕","amount":12.5}');
    expect(file.name).toBe("export.json");
    expect(file.size).toBe(new TextEncoder().encode('{"payee":"Café Zoë ☕","amount":12.5}').length);
  });

  it("round-trips base64 binary content byte for byte", async () => {
    const bytes = new Uint8Array(70000).map((_, i) => (i * 31) % 256);
    const base64 = Buffer.from(bytes).toString("base64");
    const file = new File(Paths.cache, "book.xlsx");
    file.create({ overwrite: true });
    file.write(base64, { encoding: "base64" });
    expect(await file.base64()).toBe(base64);
    expect(Buffer.from(await file.bytes()).equals(Buffer.from(bytes))).toBe(true);
  });

  it("delete removes the file and is idempotent", async () => {
    const file = new File(Paths.cache, "export.csv");
    file.create({ overwrite: true });
    file.write("a,b", { encoding: "utf8" });
    file.delete();
    file.delete();
    expect(file.exists).toBe(false);
    expect(readMemoryFile(file.uri)).toBeNull();
    await expect(file.text()).rejects.toThrow();
  });

  it("never touches the bridge", () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    const file = new File(Paths.cache, "export.json");
    file.create({ overwrite: true });
    file.write('{"balance":5000}', { encoding: "utf8" });
    void file.exists;
    file.delete();
    expect(fake.calls).toEqual([]);
    expect(fake.disk.size).toBe(0);
  });

  it("lists files and folders in a memory directory", () => {
    const dir = new Directory(Paths.cache, "sub");
    expect(dir.exists).toBe(false);
    dir.create({ intermediates: true, idempotent: true });
    expect(dir.exists).toBe(true);
    new File(dir, "a.txt").write("a");
    new File(dir, "b.txt").write("b");
    const listing = dir.list();
    expect(listing.map((item) => item.name).sort()).toEqual(["a.txt", "b.txt"]);
    expect(listing.every((item) => item instanceof File)).toBe(true);
    dir.delete();
    expect(dir.exists).toBe(false);
    expect(dir.list()).toEqual([]);
  });
});

describe("Paths.document", () => {
  it("goes through the bridge with relative segments only", async () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    const dir = new Directory(Paths.document, "autobackups");
    expect(dir.exists).toBe(false);
    dir.create({ intermediates: true, idempotent: true });
    expect(dir.exists).toBe(true);

    const file = new File(dir, "auto-backup-1765000000000.enc");
    file.create({ overwrite: true });
    expect(file.exists).toBe(false); // nothing on disk until a sealed write
    file.write("__ENCV3__:hmac.payload", { encoding: "utf8" });
    expect(fake.calls).toContain("write:autobackups/auto-backup-1765000000000.enc");
    expect(file.exists).toBe(true);
    expect(file.size).toBe("__ENCV3__:hmac.payload".length);
    expect(await file.text()).toBe("__ENCV3__:hmac.payload");

    const listing = dir.list();
    expect(listing).toHaveLength(1);
    expect(listing[0]).toBeInstanceOf(File);
    expect(listing[0].name).toBe("auto-backup-1765000000000.enc");

    file.delete();
    expect(file.exists).toBe(false);
    await expect(file.text()).rejects.toThrow();
    dir.delete();
    expect(dir.exists).toBe(false);
  });

  it("surfaces a refused (unsealed) write as a throw", () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    const file = new File(Paths.document, "autobackups", "x.enc");
    expect(() => file.write('{"balance":5000}', { encoding: "utf8" })).toThrow();
    expect(() => file.write("__ENCV3__:x", { encoding: "base64" })).toThrow();
    expect(() => file.write(new Uint8Array([1, 2, 3]))).toThrow();
    expect(fake.disk.size).toBe(0);
  });

  it("is memory-only without a bridge", async () => {
    const file = new File(Paths.document, "autobackups", "x.enc");
    file.write("__ENCV3__:x", { encoding: "utf8" });
    expect(await file.text()).toBe("__ENCV3__:x");
    file.delete();
    expect(file.exists).toBe(false);
  });

  it("the root always exists and cannot be deleted", () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    expect(Paths.document.exists).toBe(true);
    Paths.document.delete();
    Paths.document.create();
    expect(fake.calls).toEqual([]);
  });
});

describe("foreign URIs", () => {
  it("are never treated as files this module owns", async () => {
    for (const uri of ["file:///etc/passwd", "blob:app://budgetark/1234", "data:text/plain,hi", "/etc/passwd"]) {
      const file = new File(uri);
      expect(file.exists).toBe(false);
      expect(file.size).toBeNull();
      expect(() => file.delete()).not.toThrow();
      expect(() => file.write("x")).toThrow();
      expect(() => file.create()).toThrow();
      await expect(file.text()).rejects.toThrow();
    }
  });
});

describe("Sharing", () => {
  it("is unavailable without a bridge", async () => {
    expect(await Sharing.isAvailableAsync()).toBe(false);
    await expect(Sharing.shareAsync("budgetark-mem:///cache/x.json")).rejects.toThrow();
  });

  it("sends the in-memory export to Save As with a bare name", async () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    expect(await Sharing.isAvailableAsync()).toBe(true);
    const file = new File(Paths.cache, "budgetark-backup-2026-12-06-0930.json");
    file.create({ overwrite: true });
    file.write('{"payee":"Café"}', { encoding: "utf8" });
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
    expect(fake.saved).toHaveLength(1);
    expect(fake.saved[0].suggestedName).toBe("budgetark-backup-2026-12-06-0930.json");
    expect(Buffer.from(fake.saved[0].base64, "base64").toString("utf8")).toBe('{"payee":"Café"}');
  });

  it("refuses anything that is not an in-memory export", async () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    fake.disk.set("autobackups/a.enc", "__ENCV3__:x");
    for (const uri of [
      "budgetark-doc:///autobackups/a.enc",
      "file:///etc/passwd",
      "budgetark-mem:///cache/missing.json",
    ]) {
      await expect(Sharing.shareAsync(uri)).rejects.toThrow();
    }
    expect(fake.saved).toEqual([]);
  });
});

describe("DocumentPicker", () => {
  it("reports a cancel without a bridge, and when the user cancels", async () => {
    expect(await DocumentPicker.getDocumentAsync({ type: "*/*" })).toEqual({
      canceled: true,
      assets: null,
    });
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    expect(await DocumentPicker.getDocumentAsync({ type: ["text/csv"] })).toEqual({
      canceled: true,
      assets: null,
    });
    expect(fake.calls).toEqual(["open:csv"]);
  });

  it("returns a readable asset for the picked file", async () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    const text = "Date,Payee\n2026-01-01,Café\n";
    fake.setNextOpen({
      name: "Statement.CSV",
      size: 999, // deliberately wrong: the stand-in measures the bytes itself
      base64: Buffer.from(text, "utf8").toString("base64"),
    });
    const result = await DocumentPicker.getDocumentAsync({
      type: ["text/csv", "text/comma-separated-values", "text/plain"],
      copyToCacheDirectory: true,
    });
    expect(fake.calls).toEqual(["open:csv,txt"]);
    if (result.canceled) throw new Error("expected a file");
    const [asset] = result.assets;
    expect(asset.name).toBe("Statement.CSV");
    expect(asset.mimeType).toBe("text/csv");
    expect(asset.size).toBe(Buffer.byteLength(text));
    expect(await new File(asset.uri).text()).toBe(text);
    expect(await new File(asset.uri).base64()).toBe(Buffer.from(text).toString("base64"));
  });

  it("releases the previous pick when a new file is picked", () => {
    const first = registerPickedFile("a.csv", new Uint8Array([1]));
    const second = registerPickedFile("../b/c.csv", new Uint8Array([2]));
    expect(new File(first).exists).toBe(false);
    expect(new File(second).exists).toBe(true);
    expect(new File(second).name).toBe(".._b_c.csv");
  });

  it("rejects a malformed reply instead of returning an empty file", async () => {
    const fake = makeBridge();
    globals.budgetarkDesktop = fake.bridge;
    fake.setNextOpen({ name: "x.csv", size: 1 } as never);
    await expect(DocumentPicker.getDocumentAsync({})).rejects.toThrow();
  });
});
