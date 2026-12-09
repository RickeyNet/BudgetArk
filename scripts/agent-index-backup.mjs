// BudgetArk - Backup fields by storage key
// Read the outgoing JSON object independently of the importer's restore-key
// inventory. Wire names which differ from the persisted name are explicit.
import ts from "typescript";

const KEY_SUFFIX = {
  budgetLimits: "budget_limits_by_month",
  payoffStrategyUpdatedAt: "payoff_strategy",
  cardInsights: "card_benefits",
  cardKeepAliveDismissals: "card_keepalive_dismissals",
};

export function backupFieldsByKey(keys, source) {
  const tree = ts.createSourceFile("exportData.ts", source, ts.ScriptTarget.Latest, true);
  let payload;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText() === "exportPayload") payload = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  if (!payload || !ts.isObjectLiteralExpression(payload)) throw new Error("Cannot index outgoing exportPayload");
  const result = new Map();
  for (const prop of payload.properties) {
    const field = prop.name?.text;
    if (field === "appVersion" || field === "exportedAt") continue;
    if (!field) throw new Error("Unrecognized backup field in exportPayload");
    const suffix = KEY_SUFFIX[field] ?? field.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
    const key = `@budgetark_${suffix}`;
    if (!keys.has(key)) throw new Error(`Map outgoing backup field ${field} to a storage key`);
    let label = `\`${field}\``;
    if (field === "user") {
      if (!ts.isObjectLiteralExpression(prop.initializer)) throw new Error("Check exported user fields");
      label += ` (only ${prop.initializer.properties.map((p) => p.name.text).join(", ")})`;
    }
    if (field === "cardInsights") label += " (when tracked; excludes bank links and do-not-re-add markers)";
    if (field === "budgetLimits") label += " (legacy current month)";
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(label);
  }
  return result;
}

export function restoreDestinations(source) {
  const tree = ts.createSourceFile("importData.ts", source, ts.ScriptTarget.Latest, true);
  const keys = new Map();
  const writes = new Map();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText() === "KEYS") {
      const value = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
      for (const prop of value.properties) keys.set(prop.name.text, prop.initializer.text);
    }
    if (ts.isCallExpression(node) && node.expression.getText() === "tempWrites.push") {
      // The importer promotes these tuples to their real keys after validation.
      const tuple = node.arguments[0];
      const dest = ts.isArrayLiteralExpression(tuple) && tuple.elements[0];
      const key = dest && ts.isBinaryExpression(dest) && ts.isPropertyAccessExpression(dest.left)
        && dest.left.expression.getText() === "KEYS" && keys.get(dest.left.name.text);
      if (!key) throw new Error("Unrecognized restore destination in tempWrites");
      const replaceOnly = ts.findAncestor(node, (n) => ts.isIfStatement(n)
        && /\bmode\s*===\s*["']replace["']/.test(n.expression.getText()));
      if (!writes.has(key) || !replaceOnly) writes.set(key, replaceOnly ? "replace only" : "yes");
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  if (!writes.size) throw new Error("No staged restore writes found in importData.ts");
  return writes;
}
