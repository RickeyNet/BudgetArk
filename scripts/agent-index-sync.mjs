// BudgetArk - Storage keys in the outgoing sync diff
// Key suffixes are paired with SyncDiff fields rather than with modules: one
// storage module can own both shared data and a device-only preference.
import ts from "typescript";

const FIELDS = [
  ["debts", "debts"],
  ["payments", "payments"],
  ["budget_entries", "budgetEntries", "non-private entries only"],
  ["budget_limits_by_month", "budgetLimits"],
  ["savings_goals", "savingsGoals"],
  ["asset_accounts", "assetAccounts"],
  ["holdings", "holdings"],
  ["custom_categories", "customCategories"],
  ["businesses", "businesses"],
  ["people", "people"],
  ["category_bucket_overrides", "categoryBucketOverrides"],
  ["net_worth_snapshots", "netWorthSnapshots"],
  ["month_start_balances", "monthStartBalances"],
  ["connection_ingest_ledger", "dismissedTransactions", "dismissals only"],
  ["debt_milestones", "debtMilestonePlan"],
  ["payoff_strategy", "payoffStrategy"],
  ["payoff_strategy", "payoffStrategyUpdatedAt"],
  ["card_benefits", "cardInsights", "card parts only; excludes bank pointers and do-not-re-add markers"],
  ["sync_preferences", "syncGroups", "enabled group names only"],
];

export function outgoingFieldsByKey(keys, source) {
  const tree = ts.createSourceFile("types.ts", source, ts.ScriptTarget.Latest);
  const diff = tree.statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === "SyncDiff");
  if (!diff) throw new Error("Missing SyncDiff interface");
  const fields = new Set(diff.members.map((m) => m.name.getText(tree)));
  fields.delete("syncTimestamp"); // Computed watermark; no source storage key.
  const byKey = new Map();
  for (const [suffix, field, detail] of FIELDS) {
    const key = `@budgetark_${suffix}`;
    if (!keys.has(key) || !fields.delete(field)) throw new Error(`Stale sync mapping: ${key} → ${field}`);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(`\`${field}\`${detail ? ` (${detail})` : ""}`);
  }
  if (fields.size) throw new Error(`Map new SyncDiff fields in scripts/agent-index-sync.mjs: ${[...fields].join(", ")}`);
  return byKey;
}
