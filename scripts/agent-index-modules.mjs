// BudgetArk - Agent index module analysis
// Read public names and direct dependencies without evaluating application code.
import path from "node:path";
import ts from "typescript";

export function analyzeModule(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const names = new Set();
  const imports = new Set();

  function addBinding(name) {
    if (ts.isIdentifier(name)) names.add(name.text);
    else for (const item of name.elements) if (ts.isBindingElement(item)) addBinding(item.name);
  }

  for (const node of tree.statements) {
    if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause;
      if (!clause) names.add("* (re-exports)");
      else if (ts.isNamespaceExport(clause)) names.add(clause.name.text);
      else for (const item of clause.elements) names.add(item.name.text);
    } else if (ts.isExportAssignment(node)) {
      const expr = node.expression;
      // A memo-wrapped component still has a searchable local name.
      let name = ts.isIdentifier(expr) ? expr : null;
      if (ts.isCallExpression(expr) && /^(?:React\.)?(?:memo|forwardRef)$/.test(expr.expression.getText(tree))) {
        const component = expr.arguments[0];
        if (component && ts.isIdentifier(component)) name = component;
      }
      names.add(name ? `${name.text} (default)` : "default");
    } else if (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) addBinding(decl.name);
      } else if (node.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) {
        names.add(node.name ? `${node.name.text} (default)` : "default");
      } else if (node.name) names.add(node.name.text);
    } else if (ts.isExpressionStatement(node) && ts.isBinaryExpression(node.expression)) {
      const { left, operatorToken } = node.expression;
      if (operatorToken.kind === ts.SyntaxKind.EqualsToken && left.getText(tree) === "module.exports") {
        names.add("module.exports");
      }
    }
  }

  function collectImports(node) {
    let spec;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = node.moduleSpecifier;
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) spec = node.argument.literal;
    else if (ts.isCallExpression(node)) {
      const fn = node.expression;
      if (fn.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(fn) && fn.text === "require")) {
        spec = node.arguments[0];
      }
    }
    if (spec && ts.isStringLiteralLike(spec) && spec.text.startsWith(".")) imports.add(spec.text);
    ts.forEachChild(node, collectImports);
  }
  collectImports(tree);
  return { exports: [...names], imports };
}

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", ".cjs"];

export function resolveRelative(from, spec, files) {
  const base = path.posix.join(path.posix.dirname(from), spec);
  if (files.has(base)) return [{ path: base }];
  const appImport = from === "App.tsx" || from === "index.js" || from.startsWith("src/");
  function find(stem, suffix) {
    for (const ext of EXTENSIONS) {
      const candidate = stem + suffix + ext;
      if (files.has(candidate)) return candidate;
    }
  }
  const stems = [base, `${base}/index`];
  const common = find(stems[0], "") ?? find(stems[1], "");
  let web;
  if (appImport && !testCommand(from) && !isTestHelper(from)) {
    for (const stem of stems) {
      web = find(stem, ".web") ?? find(stem, "");
      if (web) break;
    }
  }
  if (common === web || !web) {
    if (common) return [{ path: common }];
    // ESM-style TypeScript imports use the emitted .js extension.
    if (/\.js$/.test(base)) {
      const typed = find(base.slice(0, -3), "");
      if (typed) return [{ path: typed }];
    }
    return [];
  }
  if (/\.web\.[^.]+$/.test(from)) return [{ path: web, platform: "web" }];
  const edges = [];
  const fromHasWebSibling = EXTENSIONS.some((ext) => files.has(from.replace(/\.[^.]+$/, `.web${ext}`)));
  if (!fromHasWebSibling) edges.push({ path: web, platform: "web" });
  if (common) edges.push({ path: common, platform: "native" });
  return edges;
}

export const isTestHelper = (file) => file.includes("/__tests__/") && !testCommand(file);

export function testCommand(file) {
  if (/^worker\/quotes-proxy\/.*\.test\.ts$/.test(file)) {
    return `npm --prefix worker/quotes-proxy test -- ${file.slice("worker/quotes-proxy/".length)}`;
  }
  if (/^scripts\/__tests__\/.*\.test\.mjs$/.test(file)) return `node --test ${file}`;
  if (/^(?:src\/(?:.*\/)?|desktop\/)__tests__\/.*\.test\.ts$/.test(file)) {
    return `npm test -- --runTestsByPath ${file}`;
  }
  return null;
}
