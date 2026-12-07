/**
 * BudgetArk - Desktop shell build
 *
 * Bundles the main process and the preload script into desktop/build/.
 * Both are bundled (rather than compiled file-by-file) because a sandboxed
 * preload cannot `require` local modules, and both import the shared bridge
 * contract from ../src/platform/. `electron` stays external: the runtime
 * provides it.
 */
import { build } from "esbuild";

const shared = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  sourcemap: false,
  logLevel: "info",
};

await build({ ...shared, entryPoints: ["main/main.ts"], outfile: "build/main.js" });
await build({ ...shared, entryPoints: ["preload/preload.ts"], outfile: "build/preload.js" });
// The Teller Connect window's own preload: no app bridge in it.
await build({
  ...shared,
  entryPoints: ["preload/tellerPreload.ts"],
  outfile: "build/tellerPreload.js",
});
