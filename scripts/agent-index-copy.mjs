// BudgetArk - English copy lookup
// Follow the English locale assembly rather than guessing runtime keys from
// fragment names. Keep call-site lines live and out of the committed maps.
import path from "node:path";
import ts from "typescript";

const EN = "src/i18n/locales/en/";

export function englishCopy(sources) {
  const fragments = new Map();
  const imports = new Map();
  for (const [file, source] of sources) {
    if (!file.startsWith(EN) || !file.endsWith(".ts")) continue;
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    for (const stmt of tree.statements) {
      if (ts.isImportDeclaration(stmt) && file === EN + "index.ts") {
        const bindings = stmt.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const spec of bindings.elements) {
            imports.set(spec.name.text, `${path.posix.join(EN, stmt.moduleSpecifier.text)}.ts:${(spec.propertyName ?? spec.name).text}`);
          }
        }
      }
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) fragments.set(`${file}:${decl.name.getText()}`, decl.initializer);
      }
    }
  }
  const entries = [];
  function walk(node, key) {
    if (!node) throw new Error(`Missing English locale fragment for ${key}`);
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return walk(node.expression, key);
    if (ts.isStringLiteralLike(node)) {
      const tree = node.getSourceFile();
      const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      entries.push({ key, text: node.text, location: `${tree.fileName}:${line}` });
    } else if (ts.isIdentifier(node) && imports.has(node.text)) {
      walk(fragments.get(imports.get(node.text)), key);
    } else if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        const child = key ? `${key}.${prop.name.text}` : prop.name.text;
        walk(ts.isShorthandPropertyAssignment(prop) ? prop.name : prop.initializer, child);
      }
    } else throw new Error(`Unsupported English locale value for ${key}: ${ts.SyntaxKind[node.kind]}`);
  }
  walk(fragments.get(`${EN}index.ts:en`), "");
  return entries;
}

// A template's fixed text, split where a value goes in. A span naming a
// same-file const string or template is spliced in, so `${base}.name` with
// base = `a.${x}` reads as ["a.", ".name"]. null when not a string at all.
function templateParts(node, consts, depth = 0) {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (!ts.isTemplateExpression(node)) return null;
  const parts = [node.head.text];
  for (const span of node.templateSpans) {
    const ref = unwrap(span.expression);
    const inner = depth < 4 && ts.isIdentifier(ref) && consts.has(ref.text)
      ? templateParts(consts.get(ref.text), consts, depth + 1) : null;
    if (inner) {
      parts[parts.length - 1] += inner[0];
      parts.push(...inner.slice(1));
      parts[parts.length - 1] += span.literal.text;
    } else parts.push(span.literal.text);
  }
  return parts;
}

// `a.${x}.label` -> /^a\..+\.label$/. The fixed start must name a namespace
// ("a."): an unknown `${base}.name` would match every key ending in .name.
function templatePattern(node, consts) {
  const parts = ts.isTemplateExpression(node) ? templateParts(node, consts) : null;
  if (!parts || !/^[\w-]+\./.test(parts[0])) return null;
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${parts.map(esc).join(".+")}$`);
}

const unwrap = (node) => (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
  || ts.isSatisfiesExpression(node) ? unwrap(node.expression) : node);

/** `const NAME = ...` initializers at any depth, for following keys in the
 * same file. A name declared twice is left out: which one a use sees depends
 * on scope, and a wrong guess would invent a call site. */
function fileConsts(tree) {
  const consts = new Map();
  const seen = new Set();
  (function visit(node) {
    if (ts.isVariableDeclarationList(node) && node.flags & ts.NodeFlags.Const) {
      for (const decl of node.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        const name = decl.name.text;
        if (seen.has(name)) consts.delete(name);
        else consts.set(name, unwrap(decl.initializer));
        seen.add(name);
      }
    }
    ts.forEachChild(node, visit);
  })(tree);
  return consts;
}

// The object literals an array expression can hold: array literals (spreads
// included), ?: / ?? / || branches, same-file consts and every value of a
// key table (`ROWS[menu]`). null when any part is opaque.
function arrayRows(node, consts, depth = 0) {
  node = unwrap(node);
  if (depth > 6) return null;
  const all = (nodes) => {
    const rows = [];
    for (const n of nodes) {
      const found = arrayRows(n, consts, depth + 1);
      if (!found) return null;
      rows.push(...found);
    }
    return rows;
  };
  if (ts.isConditionalExpression(node)) return all([node.whenTrue, node.whenFalse]);
  if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
    || node.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return all([node.left, node.right]);
  if (ts.isArrayLiteralExpression(node)) {
    const rows = [];
    for (const el of node.elements) {
      if (ts.isSpreadElement(el)) {
        const spread = arrayRows(el.expression, consts, depth + 1);
        if (!spread) return null;
        rows.push(...spread);
      } else if (ts.isObjectLiteralExpression(unwrap(el))) rows.push(unwrap(el));
      else return null;
    }
    return rows;
  }
  if (ts.isIdentifier(node) && consts.has(node.text)) return arrayRows(consts.get(node.text), consts, depth + 1);
  const table = (ts.isElementAccessExpression(node) || ts.isPropertyAccessExpression(node))
    && ts.isIdentifier(node.expression) && consts.get(node.expression.text);
  if (table && ts.isObjectLiteralExpression(table)) {
    const values = table.properties.filter((p) => ts.isPropertyAssignment(p)
      && (!ts.isPropertyAccessExpression(node) || p.name.getText() === node.name.text));
    return values.length && !values.some((p) => !ts.isPropertyAssignment(p)) ? all(values.map((p) => p.initializer)) : null;
  }
  return null;
}

const ITERATORS = new Set(["map", "forEach", "flatMap", "filter", "find", "some", "every"]);

// `rows.map((row) => t(row.title))`: the array `row` comes from, when `row`
// is the callback's first parameter.
function callbackSource(param) {
  const fn = param.parent;
  if (!(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || fn.parameters[0] !== param) return null;
  const call = fn.parent;
  if (!ts.isCallExpression(call) || call.arguments[0] !== fn || !ts.isPropertyAccessExpression(call.expression)
    || !ITERATORS.has(call.expression.name.text)) return null;
  return call.expression.expression;
}

/** The declaration an identifier names, by walking out through enclosing parameter lists. */
function parameterNamed(node, name) {
  for (let scope = node.parent; scope; scope = scope.parent) {
    if (ts.isArrowFunction(scope) || ts.isFunctionExpression(scope) || ts.isFunctionDeclaration(scope)) {
      const param = scope.parameters.find((p) => ts.isIdentifier(p.name) && p.name.text === name);
      if (param) return param;
    }
  }
  return null;
}

// The keys an argument can evaluate to, as { node, via }: each branch of ?:
// and each side of ?? / ||; in the same file, every value of a key table
// (`TABLE[k]`, `TABLE.k`), the body of a one-expression helper (`keyFor(x)`)
// and a field of the rows a callback iterates (`rows.map((r) => t(r.title))`).
// A literal leaf is a real call site; anything else stays opaque.
function keyBranches(node, consts, via = null, depth = 0) {
  node = unwrap(node);
  const again = (n, v = via) => (depth > 4 ? [{ node: n, via: v }] : keyBranches(n, consts, v, depth + 1));
  if (ts.isConditionalExpression(node)) return [...again(node.whenTrue), ...again(node.whenFalse)];
  if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
    || node.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
    return [...again(node.left), ...again(node.right)];
  }
  const table = (ts.isElementAccessExpression(node) || ts.isPropertyAccessExpression(node))
    && ts.isIdentifier(node.expression) && consts.get(node.expression.text);
  if (table && ts.isObjectLiteralExpression(table)) {
    const name = node.expression.text;
    const values = table.properties.filter((p) => ts.isPropertyAssignment(p)
      && (!ts.isPropertyAccessExpression(node) || p.name.getText() === node.name.text));
    if (values.length && values.every((p) => ts.isStringLiteralLike(unwrap(p.initializer)))) {
      return values.flatMap((p) => again(p.initializer, name));
    }
  }
  // `row.title` where `row` is a callback parameter over a same-file array:
  // each row's `title` (rows without one are skipped).
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const param = parameterNamed(node, node.expression.text);
    const source = param && callbackSource(param);
    const rows = source && arrayRows(source, consts);
    if (rows?.length) {
      const name = `${source.getText()}[].${node.name.text}`;
      const values = rows.flatMap((row) => row.properties.filter((p) => ts.isPropertyAssignment(p)
        && p.name.getText() === node.name.text));
      if (values.length) return values.flatMap((p) => again(p.initializer, name));
    }
  }
  const helper = ts.isCallExpression(node) && ts.isIdentifier(node.expression) && consts.get(node.expression.text);
  if (helper && ts.isArrowFunction(helper) && !ts.isBlock(helper.body)) return again(helper.body, `${node.expression.text}()`);
  return [{ node, via }];
}

export function copyLookup(sources, query) {
  const baseKey = (key) => key.replace(/_(one|other|zero|two|few|many)$/, "");
  const matches = englishCopy(sources).filter((e) => e.key === query || baseKey(e.key) === query
    || e.text.toLowerCase() === query.toLowerCase());
  const uses = new Map();
  const dynamic = [];
  const templates = [];
  let branched = 0;
  let unresolved = 0;
  for (const [file, text] of sources) {
    if (!(file === "App.tsx" || file.startsWith("src/")) || !/\.tsx?$/.test(file)
      || file.includes("/__tests__/") || file.includes("/locales/")) continue;
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const consts = fileConsts(tree);
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const fn = node.expression;
        const name = ts.isIdentifier(fn) ? fn.text : ts.isPropertyAccessExpression(fn) ? fn.name.text : null;
        const arg = node.arguments[0];
        if (name === "t" && arg) {
          const line = tree.getLineAndCharacterOfPosition(arg.getStart()).line + 1;
          const location = `${file}:${line}`;
          const site = `${location}  ${arg.getText().replace(/\s+/g, " ").slice(0, 110)}`;
          const branches = keyBranches(arg, consts);
          let opaque = false;
          let template = false;
          for (const { node: leaf, via } of branches) {
            if (ts.isStringLiteralLike(leaf)) {
              if (!uses.has(leaf.text)) uses.set(leaf.text, []);
              uses.get(leaf.text).push(via ? `${location} (via ${via})` : location);
              continue;
            }
            const pattern = templatePattern(leaf, consts);
            if (pattern) {
              templates.push({ pattern, site });
              template = true;
            } else opaque = true;
          }
          if (branches.length > 1 || branches[0].via || template || opaque) {
            dynamic.push(`${site}  [${opaque ? "unresolved" : template ? "template" : "branches"}]`);
            if (opaque) unresolved++;
            else if (!template) branched++;
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  const summary = `${dynamic.length} non-literal calls: ${branched} resolved by branch or key table, `
    + `${dynamic.length - branched - unresolved} templates checked by key pattern, ${unresolved} unresolved.`;
  if (query === "--dynamic") return [summary, ...dynamic];
  if (!matches.length) return [];
  const lines = [];
  for (const e of matches) {
    const sites = new Set([...(uses.get(e.key) ?? []), ...(uses.get(baseKey(e.key)) ?? [])]);
    const possible = new Set(templates.filter((t) => t.pattern.test(e.key) || t.pattern.test(baseKey(e.key)))
      .map((t) => t.site));
    lines.push(`${e.key} = ${JSON.stringify(e.text)}`, `  English: ${e.location}`,
      `  Literal call sites (${sites.size}):`, ...[...sites].map((s) => `    ${s}`));
    if (possible.size) {
      lines.push(`  Possible template call sites (${possible.size}; the key pattern matches, the value is unchecked):`,
        ...[...possible].map((s) => `    ${s}`));
    }
  }
  lines.push(`${summary} List them: npm run index:copy -- --dynamic`);
  return lines;
}
