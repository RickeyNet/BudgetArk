/**
 * Egress allowlist (CLAUDE.md rule 4). The app's core promise is that data
 * never leaves the device except to a short list of destinations, each
 * disclosed before first use. Breaking that is silent: a new fetch to an
 * analytics host works, passes every test, and ships.
 *
 * This suite reads the source (src/, App.tsx, desktop/main, desktop/preload)
 * and fails on:
 *   - a network primitive (fetch, sockets, WebView, a network module...) in
 *     a file not listed in NETWORK_FILES, or a new kind in a listed file;
 *   - a URL literal whose host is not in HOSTS, or that isn't https/wss;
 *   - a telemetry / analytics SDK in package.json or desktop/package.json;
 *   - NetInfo configured anywhere but sync/netInfoConfig.ts, or with its
 *     Google reachability ping switched back on.
 * Entries that no longer match anything fail too, so the lists stay true.
 *
 * Adding a network call? Read rule 4 first: minimum payload, https, and a
 * plain-language disclosure before first use (connectionsDisclosure.ts,
 * exchangeRatesDisclosure.ts). Then list the file and host here with the
 * reason - this list is where the review happens. On desktop the request
 * must also be recognised by platform/desktopEgressPolicy.ts.
 *
 * Only URL literals are checked: a host assembled at runtime (the user's own
 * SimpleFIN bridge) or given without a scheme (Teller's api.teller.io, pinned
 * by desktopEgressPolicy.test.ts) is invisible here, which is why the call
 * sites are pinned too.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(__dirname, "..", "..");
const SCAN = ["src", "App.tsx", "desktop/main", "desktop/preload"];

/**
 * Every file that can reach the network, and what with. Kinds: `fetch`,
 * `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `loadURL`, or
 * `import:<module>` for a module in NETWORK_MODULES.
 */
const NETWORK_FILES: Record<string, Record<string, string>> = {
  "src/services/quotesService.ts": {
    fetch: "quotes proxy, ticker symbols only (rule 4)",
  },
  "src/utils/exchangeRates.ts": {
    fetch: "public exchange-rate table, no parameters; opt-in, disclosed",
  },
  "src/services/connections/simplefinClient.ts": {
    fetch: "the user's own SimpleFIN bridge; https enforced in simplefinParser",
  },
  "src/services/connections/tellerMtlsClient.ts": {
    "import:react-native-tcp-socket": "Teller API over mutual TLS (api.teller.io)",
  },
  "src/components/TellerConnectModal.tsx": {
    "import:react-native-webview": "Teller Connect enrollment page (cdn.teller.io)",
  },
  "src/platform/web/fetch.ts": {
    fetch: "desktop: routes the page's fetch calls to the main process egress policy",
  },
  "src/sync/transportService.ts": {
    "import:react-native-tcp-socket": "LAN partner sync",
  },
  "src/sync/discoveryService.ts": {
    "import:react-native-zeroconf": "LAN partner discovery (mDNS)",
  },
  "src/sync/autoSyncManager.ts": {
    "import:@react-native-community/netinfo": "Wi-Fi state and SSID for auto-sync; no requests (netInfoConfig)",
  },
  "src/sync/pairingService.ts": {
    "import:@react-native-community/netinfo": "Wi-Fi state and SSID for pairing; no requests (netInfoConfig)",
  },
  "src/sync/netInfoConfig.ts": {
    "import:@react-native-community/netinfo": "turns NetInfo's reachability ping off",
  },
  "App.tsx": {
    "import:expo-updates": "OTA updates from EAS only (app.json updates.url, pinned below); isUpdateSafe fails closed",
  },
  "src/components/AppErrorBoundary.tsx": {
    "import:expo-updates": "reloadAsync after a crash; no request",
  },
  "src/components/FeatureGuideModal.tsx": {
    "import:expo-updates": "reads runtimeVersion; no request",
  },
  "src/screens/ProfileScreen.tsx": {
    "import:expo-updates": "reads runtimeVersion; no request",
  },
  "desktop/main/egress.ts": {
    "import:tls": "Teller mutual TLS, after desktopEgressPolicy accepts the request",
  },
  "desktop/main/main.ts": {
    "import:electron.net": "the main process's fetch, handed to Egress (desktopEgressPolicy)",
    fetch: "net.fetch, only through Egress after desktopEgressPolicy accepts the request",
    loadURL: "loads the app's own bundled origin",
  },
  "desktop/main/lanSync.ts": {
    "import:net": "LAN partner sync",
  },
  "desktop/main/mdns.ts": {
    "import:dgram": "LAN partner discovery (mDNS)",
  },
  "desktop/main/tellerConnect.ts": {
    loadURL: "Teller Connect enrollment page, from an inline data: URL",
  },
};

/** Modules that open connections. Importing one is a network capability. */
const NETWORK_MODULES = new Set([
  "react-native-tcp-socket",
  "react-native-zeroconf",
  "react-native-webview",
  "react-native-udp",
  "@react-native-community/netinfo",
  "expo-updates",
  "net",
  "tls",
  "http",
  "https",
  "http2",
  "dgram",
  "undici",
  "axios",
  "ws",
]);
const NETWORK_GLOBALS = new Set(["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "loadURL"]);

/** Every host a URL literal may name. `egress`: the app connects to it. `link`: the user opens it in a browser. */
const HOSTS: Record<string, { use: "egress" | "link"; why: string }> = {
  "quotes.budgetark.app": { use: "egress", why: "quotes proxy (Cloudflare Worker)" },
  "open.er-api.com": { use: "egress", why: "exchange rates" },
  "cdn.teller.io": { use: "egress", why: "Teller Connect script, loaded in the enrollment WebView" },
  "budgetark.app": { use: "link", why: "website; also the Teller Connect WebView's baseUrl (nothing is fetched from it)" },
  "github.com": { use: "link", why: "issues, release notes" },
  "beta-bridge.simplefin.org": { use: "link", why: "SimpleFIN setup guide" },
  "teller.io": { use: "link", why: "Teller setup guide" },
  "cash.app": { use: "link", why: "tip jar (desktop)" },
  "venmo.com": { use: "link", why: "tip jar (desktop)" },
};

/** Telemetry, analytics and crash-reporting SDKs. None may be a dependency. */
const TELEMETRY = /(^|[/@-])(sentry|firebase|analytics|amplitude|segment|mixpanel|bugsnag|posthog|datadog|appcenter|newrelic|crashlytics|instabug|logrocket|appsflyer|onesignal|heap|hotjar|fullstory|rollbar|raygun|insights)([/-]|$)/i;

// --- source scan --------------------------------------------------------------
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");
const files: string[] = [];
const walk = (p: string) => {
  const stat = fs.statSync(p);
  if (stat.isDirectory()) {
    if (path.basename(p) === "__tests__" || path.basename(p) === "node_modules") return;
    for (const entry of fs.readdirSync(p)) walk(path.join(p, entry));
  } else if (/\.(ts|tsx|js|mjs)$/.test(p) && !/\.(test|d)\.ts$/.test(p)) {
    files.push(p);
  }
};
for (const entry of SCAN) walk(path.join(ROOT, entry));

const found = new Map<string, Set<string>>(); // file -> kinds
const urls: { file: string; url: string }[] = [];
const netInfoConfigure: string[] = [];
const URL_RE = /\b(https?|wss?):\/\/([A-Za-z0-9.-]+\.[A-Za-z]{2,}|localhost|\d{1,3}(?:\.\d{1,3}){3})/g;

for (const file of files) {
  const name = rel(file);
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const kinds = new Set<string>();
  const moduleUse = (spec: string, node: ts.Node) => {
    const bare = spec.replace(/^node:/, "");
    if (NETWORK_MODULES.has(bare)) kinds.add(`import:${bare}`);
    if (bare === "electron" && ts.isImportDeclaration(node)) {
      const named = node.importClause?.namedBindings;
      if (named && ts.isNamedImports(named) && named.elements.some((e) => (e.propertyName ?? e.name).text === "net")) {
        kinds.add("import:electron.net");
      }
    }
  };
  const visit = (node: ts.Node) => {
    const typeOnly = (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) || (ts.isExportDeclaration(node) && node.isTypeOnly);
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!typeOnly) moduleUse(node.moduleSpecifier.text, node);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      moduleUse(node.arguments[0].text, node);
    } else if (ts.isIdentifier(node) && NETWORK_GLOBALS.has(node.text)) {
      // NetInfo.fetch() reads the connection state; it sends nothing.
      const parent = node.parent;
      const onNetInfo =
        ts.isPropertyAccessExpression(parent) && parent.name === node && ts.isIdentifier(parent.expression) && parent.expression.text === "NetInfo";
      if (!onNetInfo) kinds.add(node.text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) {
      for (const m of node.text.matchAll(URL_RE)) urls.push({ file: name, url: m[0] });
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "configure" &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "NetInfo"
    ) {
      netInfoConfigure.push(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (kinds.size) found.set(name, kinds);
}

const RULE = "CLAUDE.md rule 4: minimum payload, https, a disclosure before first use. Then list it in egressAllowlist.test.ts with the reason.";

describe("egress allowlist", () => {
  it("scans the source", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(found.size).toBeGreaterThan(5);
  });

  it("only listed files reach the network, each only in the listed ways", () => {
    const unlisted: string[] = [];
    for (const [file, kinds] of found)
      for (const kind of kinds) if (!NETWORK_FILES[file]?.[kind]) unlisted.push(`${file}: ${kind}`);
    if (unlisted.length) throw new Error(`New network capability:\n  ${unlisted.join("\n  ")}\n${RULE}`);
  });

  it("has no stale entries in NETWORK_FILES", () => {
    const stale: string[] = [];
    for (const [file, kinds] of Object.entries(NETWORK_FILES))
      for (const kind of Object.keys(kinds)) if (!found.get(file)?.has(kind)) stale.push(`${file}: ${kind}`);
    expect(stale).toEqual([]);
  });

  it("every URL literal is https/wss to a listed host", () => {
    const bad = urls
      .filter(({ url }) => {
        const [scheme, host] = url.split("://");
        return !["https", "wss"].includes(scheme) || !HOSTS[host.toLowerCase()];
      })
      .map(({ file, url }) => `${file}: ${url}`);
    if (bad.length) throw new Error(`Unlisted or insecure destination:\n  ${[...new Set(bad)].join("\n  ")}\n${RULE}`);
  });

  it("has no stale entries in HOSTS", () => {
    const seen = new Set(urls.map(({ url }) => url.split("://")[1].toLowerCase()));
    expect(Object.keys(HOSTS).filter((h) => !seen.has(h))).toEqual([]);
  });

  it("ships no telemetry or analytics SDK", () => {
    const deps = ["package.json", "desktop/package.json"].flatMap((p) => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
      return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies }).map((d) => `${p}: ${d}`);
    });
    expect(deps.filter((d) => TELEMETRY.test(d.split(": ")[1]))).toEqual([]);
  });

  it("OTA updates come only from EAS", () => {
    const app = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8"));
    expect(new URL(app.expo.updates.url).host).toBe("u.expo.dev");
  });

  it("NetInfo is configured in one place, with its Google reachability ping off", () => {
    // NetInfo.configure resets every option it isn't given, so a second call
    // elsewhere would switch the ping back on.
    expect(netInfoConfigure).toEqual(["src/sync/netInfoConfig.ts"]);
    jest.isolateModules(() => {
      const configure = jest.fn();
      jest.doMock("@react-native-community/netinfo", () => ({ __esModule: true, default: { configure } }), { virtual: true });
      require("../sync/netInfoConfig").configureNetInfo();
      expect(configure).toHaveBeenCalledTimes(1);
      const options = configure.mock.calls[0][0];
      expect(options.reachabilityShouldRun()).toBe(false);
      expect(options.shouldFetchWiFiSSID).toBe(true);
    });
  });
});
