/**
 * BudgetArk - expo-file-system stand-in (desktop / web)
 * File: src/platform/web/fileSystem.ts
 *
 * Metro resolves `expo-file-system` to this file on the web platform (see
 * metro.config.js); expo-file-system itself has no web implementation. It
 * covers the `File` / `Directory` / `Paths` calls the app makes and sends
 * each one to the right place for a desktop:
 *
 *  - `Paths.cache` is MEMORY ONLY. On phones the cache directory holds an
 *    export for the seconds the share sheet needs it; on desktop the
 *    export goes straight from memory to the Save As dialog (sharing.ts),
 *    so a plaintext export never sits in a temp folder at all. Files the
 *    user picks with Open (documentPicker.ts) are held here too.
 *  - `Paths.document` is the app's private documents folder, owned by the
 *    main process, which accepts sealed envelopes only (auto-backups and
 *    receipt photos are sealed before they are written).
 *
 * In a plain browser tab there is no bridge and `Paths.document` is memory
 * as well, so a layout preview never persists anything.
 *
 * Any other URI (blob:, file:, data:) is not a file this module owns: it
 * reports `exists: false` and reads reject, rather than guessing.
 */

import { getDesktopBridge, type DesktopDocumentsBridge } from "../desktopBridge";

const MEMORY_ROOT = "budgetark-mem://";
const DOCUMENT_ROOT = "budgetark-doc://";
const CACHE_URI = `${MEMORY_ROOT}/cache`;
const PICKED_URI = `${MEMORY_ROOT}/picked`;

/* ── Bytes ── */

const BASE64_CHUNK = 0x8000;

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  }
  return btoa(binary);
};

export const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const utf8ToBytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const bytesToUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/* ── Backends ── */

const memoryFiles = new Map<string, Uint8Array>();
const memoryDirectories = new Set<string>([CACHE_URI]);

type Location =
  | { kind: "memory"; uri: string }
  | { kind: "document"; segments: string[]; documents: DesktopDocumentsBridge }
  | { kind: "foreign" };

const locate = (uri: string): Location => {
  if (uri.startsWith(DOCUMENT_ROOT)) {
    const bridge = getDesktopBridge();
    if (!bridge) return { kind: "memory", uri };
    return {
      kind: "document",
      segments: uri.slice(DOCUMENT_ROOT.length).split("/").filter(Boolean),
      documents: bridge.documents,
    };
  }
  if (uri.startsWith(MEMORY_ROOT)) return { kind: "memory", uri };
  return { kind: "foreign" };
};

const stripTrailingSlash = (uri: string): string =>
  uri.length > 1 && uri.endsWith("/") && !uri.endsWith("://")
    ? uri.replace(/\/+$/, "")
    : uri;

type PathPart = string | File | Directory;

const joinUri = (parts: PathPart[]): string => {
  if (parts.length === 0) throw new Error("A file path is required");
  const [first, ...rest] = parts.map((part) =>
    typeof part === "string" ? part : part.uri
  );
  let uri = stripTrailingSlash(first);
  for (const segment of rest) {
    const cleaned = segment.replace(/^\/+|\/+$/g, "");
    if (cleaned.length > 0) uri = `${uri}/${cleaned}`;
  }
  return uri;
};

const lastSegment = (uri: string): string => {
  const rest = uri.slice(uri.indexOf("://") + 3);
  return rest.split("/").filter(Boolean).pop() ?? "";
};

const memoryDirectoryExists = (uri: string): boolean => {
  if (memoryDirectories.has(uri)) return true;
  const prefix = `${uri}/`;
  for (const key of memoryFiles.keys()) if (key.startsWith(prefix)) return true;
  return false;
};

/* ── File ── */

type WriteOptions = { encoding?: "utf8" | "base64" };

export class File {
  readonly uri: string;

  constructor(...parts: PathPart[]) {
    this.uri = joinUri(parts);
  }

  get name(): string {
    return lastSegment(this.uri);
  }

  get exists(): boolean {
    const at = locate(this.uri);
    if (at.kind === "memory") return memoryFiles.has(at.uri);
    if (at.kind === "document") return at.documents.stat(at.segments).kind === "file";
    return false;
  }

  get size(): number | null {
    const at = locate(this.uri);
    if (at.kind === "memory") return memoryFiles.get(at.uri)?.length ?? null;
    if (at.kind === "document") {
      const info = at.documents.stat(at.segments);
      return info.kind === "file" ? info.size : null;
    }
    return null;
  }

  /**
   * Phones create an empty file and then fill it. In memory that is what
   * happens here; in the documents folder nothing is written until
   * `write()`, because an empty file is not a sealed envelope and the main
   * process would (rightly) refuse it.
   */
  create(options: { overwrite?: boolean } = {}): void {
    const at = locate(this.uri);
    if (at.kind === "foreign") throw new Error("Cannot create a file here");
    if (at.kind === "memory") {
      if (memoryFiles.has(at.uri) && !options.overwrite) {
        throw new Error("File already exists");
      }
      memoryFiles.set(at.uri, new Uint8Array(0));
    }
  }

  write(content: string | Uint8Array, options: WriteOptions = {}): void {
    const at = locate(this.uri);
    if (at.kind === "foreign") throw new Error("Cannot write a file here");
    if (at.kind === "document") {
      // Sealed envelopes are text. Anything else is refused by the main
      // process anyway; failing here keeps the reason obvious.
      if (typeof content !== "string" || options.encoding === "base64") {
        throw new Error("Only encrypted text can be stored in the documents folder");
      }
      at.documents.write(at.segments, content);
      return;
    }
    memoryFiles.set(
      at.uri,
      typeof content !== "string"
        ? content.slice()
        : options.encoding === "base64"
          ? base64ToBytes(content)
          : utf8ToBytes(content)
    );
  }

  bytesSync(): Uint8Array {
    const at = locate(this.uri);
    if (at.kind === "memory") {
      const bytes = memoryFiles.get(at.uri);
      if (!bytes) throw new Error("File not found");
      return bytes.slice();
    }
    if (at.kind === "document") return utf8ToBytes(this.textSync());
    throw new Error("File not found");
  }

  textSync(): string {
    const at = locate(this.uri);
    if (at.kind === "document") {
      const text = at.documents.read(at.segments);
      if (text === null) throw new Error("File not found");
      return text;
    }
    return bytesToUtf8(this.bytesSync());
  }

  base64Sync(): string {
    return bytesToBase64(this.bytesSync());
  }

  // Async on phones; kept async here so a missing file rejects the same way.
  async bytes(): Promise<Uint8Array> {
    return this.bytesSync();
  }

  async text(): Promise<string> {
    return this.textSync();
  }

  async base64(): Promise<string> {
    return this.base64Sync();
  }

  /** Idempotent: deleting a file that is already gone is not an error. */
  delete(): void {
    const at = locate(this.uri);
    if (at.kind === "memory") memoryFiles.delete(at.uri);
    else if (at.kind === "document") at.documents.remove(at.segments);
  }
}

/* ── Directory ── */

export class Directory {
  readonly uri: string;

  constructor(...parts: PathPart[]) {
    this.uri = joinUri(parts);
  }

  get name(): string {
    return lastSegment(this.uri);
  }

  get exists(): boolean {
    const at = locate(this.uri);
    if (at.kind === "memory") return memoryDirectoryExists(at.uri);
    if (at.kind === "document") {
      // The root of the documents folder always exists.
      if (at.segments.length === 0) return true;
      return at.documents.stat(at.segments).kind === "directory";
    }
    return false;
  }

  create(_options: { intermediates?: boolean; idempotent?: boolean } = {}): void {
    const at = locate(this.uri);
    if (at.kind === "foreign") throw new Error("Cannot create a folder here");
    if (at.kind === "memory") memoryDirectories.add(at.uri);
    else if (at.segments.length > 0) at.documents.makeDirectory(at.segments);
  }

  list(): (File | Directory)[] {
    const at = locate(this.uri);
    if (at.kind === "document") {
      return at.documents
        .list(at.segments)
        .map((entry) =>
          entry.isDirectory ? new Directory(this, entry.name) : new File(this, entry.name)
        );
    }
    if (at.kind === "foreign") return [];
    const prefix = `${at.uri}/`;
    const items = new Map<string, File | Directory>();
    const add = (key: string, isFile: boolean): void => {
      if (!key.startsWith(prefix)) return;
      const [child, ...deeper] = key.slice(prefix.length).split("/");
      if (!child || items.has(child)) return;
      items.set(
        child,
        isFile && deeper.length === 0 ? new File(this, child) : new Directory(this, child)
      );
    };
    for (const key of memoryFiles.keys()) add(key, true);
    for (const key of memoryDirectories) add(key, false);
    return [...items.values()];
  }

  /** Removes the folder and everything in it. Missing is fine. */
  delete(): void {
    const at = locate(this.uri);
    if (at.kind === "document") {
      if (at.segments.length > 0) at.documents.remove(at.segments);
      return;
    }
    if (at.kind === "foreign") return;
    const prefix = `${at.uri}/`;
    for (const key of [...memoryFiles.keys()]) {
      if (key.startsWith(prefix)) memoryFiles.delete(key);
    }
    for (const key of [...memoryDirectories]) {
      if (key === at.uri || key.startsWith(prefix)) memoryDirectories.delete(key);
    }
  }
}

export const Paths = {
  cache: new Directory(CACHE_URI),
  document: new Directory(DOCUMENT_ROOT),
};

/* ── For the sibling stand-ins (sharing.ts, documentPicker.ts) ── */

/** Bytes of an in-memory file, or null when the URI is not one. */
export const readMemoryFile = (uri: string): Uint8Array | null =>
  uri.startsWith(MEMORY_ROOT) ? (memoryFiles.get(uri) ?? null) : null;

let pickCounter = 0;

/**
 * Holds a file the user picked with Open and returns its URI. Each new
 * pick releases the earlier ones: every caller reads its file immediately
 * after picking, and a statement or backup should not stay in memory for
 * the life of the window.
 */
export const registerPickedFile = (name: string, bytes: Uint8Array): string => {
  const prefix = `${PICKED_URI}/`;
  for (const key of [...memoryFiles.keys()]) {
    if (key.startsWith(prefix)) memoryFiles.delete(key);
  }
  pickCounter += 1;
  const safeName = name.replace(/[\\/]/g, "_") || "file";
  const uri = `${prefix}${pickCounter}/${safeName}`;
  memoryFiles.set(uri, bytes);
  return uri;
};
