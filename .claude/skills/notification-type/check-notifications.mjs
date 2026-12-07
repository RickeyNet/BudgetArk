#!/usr/bin/env node
/**
 * BudgetArk - Notification type checker
 *
 * Every local notification type is a scheduler module in src/notifications/
 * that mirrors a pure planner's output into the OS schedule. The wiring
 * around it is spread over files nobody opens while writing the module, and
 * every miss is silent: a reminder that outlives Reset All Data, fires in
 * the old language, crowds another type out of iOS's 64 pending requests,
 * or puts something on the lock screen. This audits every module in
 * src/notifications/ against that wiring. It matches text, so a hit only
 * means the name appears there; read the hit to confirm.
 *
 *   MISS  a required touchpoint is missing (exit 1)
 *   --    a judgment call: decide and say what you did in the hand-back
 *
 * Usage:
 *   node .claude/skills/notification-type/check-notifications.mjs [module]
 *   e.g. ... check-notifications.mjs goalDeadlineReminders
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve, dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (rel) => {
  const p = join(root, rel);
  return existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n?/g, "\n") : "";
};
const walk = (rel, test, out = []) => {
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(r, test, out);
    else if (test(r)) out.push(r);
  }
  return out;
};
// Code only: block and line comments removed, so a "Do NOT call X here"
// header doesn't count as calling X.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const only = process.argv[2]?.replace(/\.ts$/, "");
const NOTIF = "src/notifications";
const modules = readdirSync(join(root, NOTIF))
  .filter((f) => f.endsWith(".ts"))
  .map((f) => basename(f, ".ts"));
if (only && !modules.includes(only)) {
  console.error(`no ${NOTIF}/${only}.ts (have: ${modules.join(", ")})`);
  process.exit(2);
}

const srcFiles = walk("src", (r) => /\.tsx?$/.test(r) && !/__tests__|\.test\.tsx?$/.test(r));
const testFiles = walk("src", (r) => /\.test\.tsx?$/.test(r));
const app = read("App.tsx");
const languageProvider = read("src/i18n/LanguageProvider.tsx");
// The reset path: the file that already cancels the original reminder type.
const resetFile = srcFiles.find((f) => /cancelAllTrackingReminders\(\)/.test(code(read(f))) && !f.startsWith(NOTIF));
const resetSrc = resetFile ? code(read(resetFile)) : "";
const localeFiles = walk("src/i18n/locales", (r) => r.endsWith("/helpersNotifications.ts"));

const info = new Map();
for (const m of modules) {
  const src = read(`${NOTIF}/${m}.ts`);
  const c = code(src);
  const constVal = (suffix) => {
    const x = new RegExp(`export const (\\w+${suffix})\\s*=\\s*"([^"]+)"`).exec(src);
    return x ? { name: x[1], value: x[2] } : null;
  };
  const planner = /from\s+"\.\.\/utils\/(\w+)"/g;
  const utilImports = [...src.matchAll(planner)].map((x) => `src/utils/${x[1]}.ts`);
  const plannerFile = utilImports.find((f) => /plan\w*\(/.test(c) && /export const plan\w+/.test(read(f)));
  const planFns = [...c.matchAll(/\b(plan[A-Z]\w*)\(/g)].map((x) => x[1]);
  const plannerSrc = plannerFile ? read(plannerFile) : "";
  const groups = new Set(
    [...(c + code(plannerSrc)).matchAll(/helpers\.notifications\.(\w+)/g)].map((x) => x[1])
  );
  const dataBlocks = [...c.matchAll(/data:\s*\{([^}]*)\}/g)].map((x) => x[1]);
  const dataKeys = new Set(dataBlocks.flatMap((b) => [...b.matchAll(/(\w+)\s*:/g)].map((x) => x[1])));
  info.set(m, {
    src, c, plannerFile, plannerSrc, planFns, groups, dataKeys,
    dataType: constVal("_DATA_TYPE"),
    channel: constVal("_CHANNEL_ID"),
    reschedule: /export const (reschedule\w+)/.exec(src)?.[1],
    cancelAll: /export const (cancelAll\w+)/.exec(src)?.[1],
  });
}

const rows = [];
let missing = 0;
const need = (ok, m, what) => {
  if (!ok) missing++;
  rows.push({ m, mark: ok ? "ok  " : "MISS", what });
};
const judge = (ok, m, what) => rows.push({ m, mark: ok ? "ok  " : "--  ", what });

const callers = (name) =>
  name ? srcFiles.filter((f) => !f.startsWith(`${NOTIF}/`) && new RegExp(`\\b${name}\\b`).test(code(read(f)))) : [];

for (const [m, x] of info) {
  if (only && m !== only) continue;
  const schedules = /scheduleNotificationAsync\(/.test(x.c);
  if (!schedules) continue;

  // Identity: the data marker is how cancel and tap routing find "ours".
  const dupe = (k) => [...info].filter(([n, y]) => n !== m && y[k] && x[k] && y[k].value === x[k].value).map(([n]) => n);
  need(!!x.dataType && !dupe("dataType").length, m,
    x.dataType ? `${x.dataType.name} = "${x.dataType.value}"${dupe("dataType").length ? ` - also used by ${dupe("dataType")}` : " (unique)"}` : "no exported *_DATA_TYPE: cancel and tap routing can't tell its requests from another type's");
  need(!!x.channel && !dupe("channel").length, m,
    x.channel ? `${x.channel.name} = "${x.channel.value}" (Android channel${dupe("channel").length ? `, also used by ${dupe("channel")}` : ", unique"})` : "no exported *_CHANNEL_ID: Android users can't mute this type on its own");

  // Lifecycle.
  need(/cancelOurScheduled|cancelScheduledNotificationAsync/.test(x.c) && /\.filter\(/.test(x.c), m,
    "cancel-then-schedule, filtered by its own data type (never cancelAllScheduledNotificationsAsync)");
  need(!/cancelAllScheduledNotificationsAsync/.test(x.c), m, "doesn't cancel other types' requests");
  need(/getPermissionsAsync\(/.test(x.c), m, "checks permission before scheduling (permission is asked only by an explicit opt-in)");
  need(!!x.cancelAll && new RegExp(`\\b${x.cancelAll}\\(`).test(resetSrc), m,
    x.cancelAll
      ? `${x.cancelAll} called on Reset All Data (${resetFile ?? "reset path not found"})`
      : `no exported cancelAll*: Reset All Data (${resetFile ?? "?"}) can't clear it, so it fires after a reset`);
  need(!!x.reschedule && new RegExp(`\\b${x.reschedule}\\(`).test(code(languageProvider)), m,
    x.reschedule
      ? `${x.reschedule} rerun on language change (src/i18n/LanguageProvider.tsx): pending copy was rendered in the old language`
      : "no exported reschedule*");
  const reschedCallers = callers(x.reschedule);
  judge(reschedCallers.some((f) => /Host\.tsx$/.test(f)) || reschedCallers.length > 1, m,
    `rescheduled from: ${reschedCallers.join(", ") || "nowhere"} - needs launch + background (a Host), and every change to what it is planned from`);
  need(m === "trackingReminders" || !/setNotificationHandler\(/.test(x.c), m,
    "no setNotificationHandler (trackingReminders.ts owns the single foreground policy)");

  // Planner, cap and tests.
  need(!!x.plannerFile, m, x.plannerFile ? `pure planner: ${x.plannerFile}` : "no pure planner in src/utils imported: the schedule can't be tested in Node");
  const capped = /MAX_SCHEDULED_\w+/.test(x.plannerSrc) || /MAX_SCHEDULED_\w+/.test(x.c);
  need(capped, m, capped ? "plan capped by a MAX_SCHEDULED_* constant" : "plan is uncapped: iOS keeps only 64 pending requests for the whole app");
  need(existsSync(join(root, `${NOTIF}/__tests__/${m}.test.ts`)), m, `scheduler test: ${NOTIF}/__tests__/${m}.test.ts`);
  const copyTest = testFiles.find((f) => {
    const t = read(f);
    // Match the planner function, not the copy group: "payments" or
    // "tracking" also appear in unrelated tests.
    return /changeLanguage\(/.test(t) && x.planFns.some((p) => new RegExp(`\\b${p}\\(`).test(t));
  });
  need(!!copyTest, m, copyTest
    ? `lock-screen copy tested in another language: ${copyTest}`
    : `no test plans this copy in another language and asserts it is content-free (groups: ${[...x.groups].join(", ") || "?"})`);

  // Payload and tap routing.
  const extra = [...x.dataKeys].filter((k) => k !== "type" && k !== "target");
  need(x.dataKeys.has("type") && !extra.length, m,
    extra.length ? `data payload carries ${extra.join(", ")}: only { type, target? } - a tab name, nothing else` : "data payload is { type, target? } only");
  if (x.dataKeys.has("target")) {
    const host = srcFiles.find((f) => f.startsWith("src/components/") && x.dataType && read(f).includes(x.dataType.name));
    need(!!host && app.includes(basename(host, ".tsx")), m,
      host ? `tap routed by ${host}, mounted in App.tsx${app.includes(basename(host, ".tsx")) ? "" : " - NOT MOUNTED"}` : "data has a target but no Host routes it");
  }

  // Opt-in.
  const gate = /get\w*Settings\(|\w+Enabled\b/.exec(x.c + code(x.plannerSrc));
  judge(!!gate, m, gate
    ? `opt-in gate: ${gate[0]} - confirm it defaults to off for existing users too`
    : "no user switch found: rule 11 says every type is off until the user turns it on");
}

// --- copy: whole notification string tables, every language ------------------
for (const f of localeFiles) {
  const src = read(f);
  const bad = src.split("\n").filter((l) => /\{\{|[$€£¥₽₴]/.test(l) && !/^\s*(\*|\/\/)/.test(l));
  need(!bad.length, "copy", `${f}: ${bad.length ? `interpolation or currency on the lock screen: ${bad[0].trim()}` : "no {{placeholders}} or currency symbols"}`);
}

// --- the shared iOS budget ---------------------------------------------------
const caps = [];
for (const f of walk("src/utils", (r) => r.endsWith(".ts") && !r.includes("__tests__"))) {
  for (const mm of read(f).matchAll(/export const (MAX_SCHEDULED_\w+)\s*=\s*(\d+)/g)) caps.push(`${mm[1]}=${mm[2]}`);
}
const total = caps.reduce((s, c) => s + Number(c.split("=")[1]), 0);
need(total <= 64, "budget", `MAX_SCHEDULED_* total ${total}/64 (${caps.join(", ")}) - uncapped types come on top; a new type must fit or lower another cap`);

// --- report -----------------------------------------------------------------
console.log(`Notification types in ${NOTIF}/ (reset path: ${resetFile ?? "?"})\n`);
let last = "";
for (const r of rows) {
  if (r.m !== last) console.log(`\n${r.m}`);
  last = r.m;
  console.log(`  ${r.mark} ${r.what}`);
}
console.log(
  `\n${missing} required touchpoint(s) missing. "--" rows are judgment calls: say what you decided.\n` +
    "Not checkable here: the settings switch is hidden on desktop (REMINDERS_SUPPORTED), the copy " +
    "reads as content-free (quote it in the hand-back), a new type defaults to off for users who already have other reminders on."
);
process.exit(missing ? 1 : 0);
