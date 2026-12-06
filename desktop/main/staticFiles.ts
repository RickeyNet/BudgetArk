/**
 * BudgetArk - Desktop Static File Resolver
 * File: desktop/main/staticFiles.ts
 *
 * Maps a request on the app's private `app://budgetark/` origin to a file
 * inside the bundled web build, and to nothing else. The app is served
 * from a custom scheme instead of file:// so it has a real origin (for the
 * Content-Security-Policy and for WebCrypto's secure-context rule) and so
 * page code cannot address arbitrary files on disk.
 *
 * Pure path logic with no Electron import, so traversal handling is unit
 * tested.
 */

import path from "path";

export const APP_SCHEME = "app";
export const APP_HOST = "budgetark";
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

/**
 * True when `target` is a page of the app itself. Compares scheme and host
 * rather than `URL.origin`: Node reports the origin of a custom scheme as
 * the string "null", which would make every comparison fail (or, worse,
 * make two different custom-scheme URLs look equal).
 */
export const isAppUrl = (target: string): boolean => {
  try {
    const url = new URL(target);
    return (
      url.protocol === `${APP_SCHEME}:` &&
      url.host === APP_HOST &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
};

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export interface ResolvedFile {
  filePath: string;
  contentType: string;
}

/**
 * Returns the file to serve, or null to answer 404. Fails closed: wrong
 * host, undecodable path, anything escaping `root`, or an unknown file
 * type all yield null.
 */
export const resolveAppFile = (root: string, requestUrl: string): ResolvedFile | null => {
  if (!isAppUrl(requestUrl)) return null;
  const url = new URL(requestUrl);

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes("\0") || pathname.includes("\\")) return null;
  if (pathname === "/" || pathname === "") pathname = "/index.html";

  const resolvedRoot = path.resolve(root);
  const filePath = path.resolve(resolvedRoot, "." + pathname);
  if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()];
  if (!contentType) return null;
  return { filePath, contentType };
};

/**
 * Content-Security-Policy for the app page.
 *   - script-src 'self': only the bundled script; no inline script, no eval.
 *   - style-src 'unsafe-inline': react-native-web injects its style sheet at
 *     runtime; styles cannot run code.
 *   - connect-src 'self': the page itself may not open any network
 *     connection. Outbound calls (quotes, exchange rates, bank bridges) are
 *     added later as named, allowlisted main-process requests - never by
 *     widening this line.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Links the app may hand to the OS (browser / mail client). */
export const isSafeExternalUrl = (target: string): boolean => {
  try {
    const { protocol } = new URL(target);
    return protocol === "https:" || protocol === "mailto:";
  } catch {
    return false;
  }
};
