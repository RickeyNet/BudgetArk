#!/usr/bin/env node
// BudgetArk - File Outline
//
// Prints the structure of a large source file - its top-level declarations
// and, inside functions and components, the named handlers, hooks, effects
// and styles - each with its line range. The big screens run to 3k lines;
// with the outline an agent reads only the range it needs (Read offset/limit)
// instead of the whole file.
//
// Usage:
//   npm run outline -- <file> [more files]   # e.g. src/screens/BudgetScreen.tsx
//   npm run outline -- --depth 1 <file>      # top level only

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const args = process.argv.slice(2);
let maxDepth = 2;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--depth") maxDepth = Number(args[++i]) || 1;
  else files.push(args[i]);
}
if (!files.length) {
  console.error("Usage: npm run outline -- [--depth N] <file> [more files]");
  process.exit(2);
}

const KIND = {
  [ts.SyntaxKind.FunctionDeclaration]: "function",
  [ts.SyntaxKind.ClassDeclaration]: "class",
  [ts.SyntaxKind.InterfaceDeclaration]: "interface",
  [ts.SyntaxKind.TypeAliasDeclaration]: "type",
  [ts.SyntaxKind.EnumDeclaration]: "enum",
  [ts.SyntaxKind.ModuleDeclaration]: "namespace",
};

const isFn = (n) => n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

/** The function body a node wraps, looking through useCallback/useMemo/memo/forwardRef. */
function bodyOf(node) {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || isFn(node)) return node.body;
  if (ts.isCallExpression(node)) {
    const fn = node.arguments.find(isFn);
    return fn ? fn.body : undefined;
  }
  return undefined;
}

/** "useCallback", "memo", "StyleSheet.create" - the call a const is initialised with. */
function callName(init) {
  if (!init || !ts.isCallExpression(init)) return "";
  return init.expression.getText().replace(/^React\./, "");
}

function describe(node) {
  if (KIND[node.kind] && node.name) return { kind: KIND[node.kind], name: node.name.text, inner: node.body };
  if (ts.isVariableStatement(node)) {
    const decl = node.declarationList.declarations[0];
    if (!decl) return null;
    const name = decl.name.getText();
    const init = decl.initializer;
    const call = callName(init);
    if (isFn(init)) return { kind: "fn", name, inner: init.body };
    if (call) return { kind: call, name, inner: bodyOf(init) };
    return { kind: node.declarationList.flags & ts.NodeFlags.Const ? "const" : "let", name };
  }
  if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
    const call = callName(node.expression);
    if (/^use(Effect|LayoutEffect|FocusEffect)$/.test(call)) return { kind: call, name: "", inner: undefined };
  }
  if (ts.isReturnStatement(node) && node.expression) {
    const e = ts.isParenthesizedExpression(node.expression) ? node.expression.expression : node.expression;
    return { kind: "return", name: ts.isJsxElement(e) || ts.isJsxFragment(e) ? "(JSX)" : "" };
  }
  if (ts.isExportAssignment(node)) return { kind: "export default", name: node.expression.getText().slice(0, 40) };
  return null;
}

function outline(file) {
  const abs = path.resolve(file);
  const text = fs.readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const total = lineOf(text.length);
  const rows = [];

  const visit = (statements, depth) => {
    for (const node of statements) {
      const d = describe(node);
      if (!d) continue;
      const start = lineOf(node.getStart(sf));
      const end = lineOf(node.end);
      const exported = ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export ? "export " : "";
      // Inside a function, one- and two-line consts and hooks (useState,
      // useTheme...) are noise: count them instead of listing them.
      if (depth > 1 && end - start < 2 && !/Effect$/.test(d.kind)) {
        const last = rows[rows.length - 1];
        if (last && last.collapsed && last.depth === depth) {
          last.count++;
          last.end = end;
        } else rows.push({ depth, start, end, count: 1, collapsed: true });
        continue;
      }
      rows.push({ depth, start, end, label: `${exported}${d.kind}${d.name ? " " + d.name : ""}` });
      if (depth < maxDepth && d.inner && ts.isBlock(d.inner) && end - start >= 15) {
        visit(d.inner.statements, depth + 1);
      }
    }
  };
  visit(sf.statements, 1);

  const rel = path.relative(process.cwd(), abs).replace(/\\/g, "/");
  const width = String(total).length;
  const out = [`${rel} (${total} lines)`];
  for (const r of rows) {
    const range = (r.start === r.end ? String(r.start).padStart(width) : `${String(r.start).padStart(width)}-${r.end}`).padEnd(
      width * 2 + 1
    );
    const span = r.end - r.start + 1;
    const label = r.collapsed ? `(${r.count} short const/hook line${r.count === 1 ? "" : "s"})` : r.label;
    out.push(`${range}  ${"  ".repeat(r.depth - 1)}${label}${!r.collapsed && span >= 40 ? `  [${span} lines]` : ""}`);
  }
  return out.join("\n");
}

for (const f of files) {
  if (!fs.existsSync(f)) {
    console.error(`outline: no such file: ${f}`);
    process.exitCode = 1;
    continue;
  }
  console.log(outline(f));
  if (files.length > 1) console.log("");
}
