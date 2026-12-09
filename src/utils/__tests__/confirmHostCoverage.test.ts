/**
 * BudgetArk - Confirm host coverage (source scan)
 * File: src/utils/__tests__/confirmHostCoverage.test.ts
 *
 * Two rules that keep the app on ONE confirmation window, enforced by
 * reading the source (nothing here renders):
 *
 * 1. No `Alert.alert` outside ConfirmHost (its no-host fallback) and the
 *    desktop shim. A system pop-up ignores the theme (user report).
 * 2. Every file that opens a `<Modal>` also mounts a `<ConfirmHost />`,
 *    one per Modal. iOS presents a dialog from the view controller it is
 *    rendered in, so a sheet without a host would swallow the
 *    confirmations raised while it is open - silently.
 */

import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../../..");

const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" || entry.name === "node_modules"
        ? []
        : sourceFiles(full);
    }
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

const files = [...sourceFiles(path.join(ROOT, "src")), path.join(ROOT, "App.tsx")];
const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

/** Comments mention "<Modal>" and "Alert.alert" freely; only code counts. */
const stripComments = (code: string): string =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("one confirmation window", () => {
  it("no system Alert outside the host's fallback and the desktop shim", () => {
    const allowed = new Set([
      "src/components/ConfirmHost.tsx",
      "src/platform/web/alert.ts",
      "src/platform/web/reactNative.ts",
    ]);
    const offenders = files
      .filter((file) => !allowed.has(rel(file)))
      .filter((file) => /\bAlert\.alert\(/.test(stripComments(fs.readFileSync(file, "utf8"))))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it("every Modal carries a ConfirmHost", () => {
    // The card takes its host as a prop (ConfirmDialog passes one; the host's own dialog none).
    const exempt = new Set(["src/components/ConfirmDialogCard.tsx"]);
    const offenders = files
      .filter((file) => file.endsWith(".tsx") && !exempt.has(rel(file)))
      .map((file) => {
        const code = stripComments(fs.readFileSync(file, "utf8"));
        // A self-closing <Modal ... /> has no content to host a dialog over.
        const modals = (code.match(/<\/Modal>/g) ?? []).length;
        const hosts = (code.match(/<ConfirmHost\b/g) ?? []).length;
        return { file: rel(file), modals, hosts };
      })
      .filter(({ file, modals, hosts }) =>
        // App.tsx also mounts the root host.
        file === "App.tsx" ? hosts < modals + 1 : hosts < modals,
      );
    expect(offenders).toEqual([]);
  });
});
