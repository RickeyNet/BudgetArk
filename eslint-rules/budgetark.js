/**
 * BudgetArk - Local ESLint Rules
 * File: eslint-rules/budgetark.js
 *
 * CLAUDE.md rules that used to rely on whoever was editing remembering them,
 * checked by the linter instead, so a slip shows up on the next
 * `npm run lint` rather than in review (or never - breaking one of these is
 * usually silent). Wired up in eslint.config.js as the `budgetark` plugin.
 *
 *   no-console-outside-dev  rule 14: console output only under __DEV__
 *   no-hex-color            "Colors come only from useTheme()"
 */

const CONSOLE_METHODS = new Set(["log", "info", "warn", "error", "debug", "trace", "table"]);

/**
 * Names of `const x = <expr implying __DEV__>` aliases in this file, e.g.
 * `const devLogging = typeof __DEV__ !== "undefined" && __DEV__;` (the
 * Jest-safe form used by modules that also run under Node).
 */
const devAliases = (program) => {
  const names = new Set();
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "VariableDeclaration" && node.kind === "const") {
      for (const d of node.declarations) {
        if (d.id.type === "Identifier" && impliesDev(d.init, names)) names.add(d.id.name);
      }
    }
    for (const key of Object.keys(node)) {
      if (key === "parent") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v.type === "string") visit(v);
    }
  };
  visit(program);
  return names;
};

/** True when `test` guarantees __DEV__ is truthy (`__DEV__`, `__DEV__ && x`, a dev alias). */
const impliesDev = (test, aliases) => {
  if (!test) return false;
  if (test.type === "Identifier") return test.name === "__DEV__" || aliases.has(test.name);
  if (test.type === "LogicalExpression" && test.operator === "&&") {
    return impliesDev(test.left, aliases) || impliesDev(test.right, aliases);
  }
  return false;
};

/** True when `test` is `!__DEV__` or `!devAlias` (the early-return guard form). */
const isNotDev = (test, aliases) =>
  !!test &&
  test.type === "UnaryExpression" &&
  test.operator === "!" &&
  impliesDev(test.argument, aliases);

const exits = (stmt) => {
  if (!stmt) return false;
  if (stmt.type === "ReturnStatement" || stmt.type === "ThrowStatement") return true;
  if (stmt.type === "BlockStatement") return stmt.body.some(exits);
  return false;
};

/**
 * Is `node` only reachable when __DEV__ is true? Accepts:
 *   if (__DEV__) { console.x() }          (also `__DEV__ && cond`)
 *   __DEV__ && console.x()
 *   if (!__DEV__) return;  ...  console.x()   (earlier statement in an enclosing block)
 */
const isDevGuarded = (node, sourceCode, aliases) => {
  let child = node;
  for (const ancestor of sourceCode.getAncestors(node).reverse()) {
    if (ancestor.type === "IfStatement" && ancestor.consequent === child && impliesDev(ancestor.test, aliases)) {
      return true;
    }
    if (ancestor.type === "ConditionalExpression" && ancestor.consequent === child && impliesDev(ancestor.test, aliases)) {
      return true;
    }
    if (ancestor.type === "LogicalExpression" && ancestor.operator === "&&" && ancestor.right === child && impliesDev(ancestor.left, aliases)) {
      return true;
    }
    if (ancestor.type === "BlockStatement" || ancestor.type === "Program") {
      const idx = ancestor.body.indexOf(child);
      for (let i = 0; i < idx; i++) {
        const stmt = ancestor.body[i];
        if (stmt.type === "IfStatement" && isNotDev(stmt.test, aliases) && exits(stmt.consequent)) return true;
      }
    }
    child = ancestor;
  }
  return false;
};

const noConsoleOutsideDev = {
  meta: {
    type: "problem",
    docs: { description: "Console output only inside an `if (__DEV__)` guard (CLAUDE.md rule 14)." },
    schema: [],
    messages: {
      unguarded:
        "console.{{method}} outside an `if (__DEV__)` guard ships to release builds. Wrap it, and never log amounts, names, tokens or balances (CLAUDE.md rule 14).",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    let aliases = null;
    return {
      MemberExpression(node) {
        if (
          node.object.type !== "Identifier" ||
          node.object.name !== "console" ||
          node.property.type !== "Identifier" ||
          !CONSOLE_METHODS.has(node.property.name)
        ) {
          return;
        }
        if (!aliases) aliases = devAliases(sourceCode.ast);
        if (isDevGuarded(node, sourceCode, aliases)) return;
        context.report({ node, messageId: "unguarded", data: { method: node.property.name } });
      },
    };
  },
};

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const noHexColor = {
  meta: {
    type: "suggestion",
    docs: { description: "Colors come from useTheme(), not hex literals." },
    schema: [
      {
        type: "object",
        properties: { allowProperties: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
    messages: {
      hex: "Hardcoded color {{value}}. Use a token from useTheme() (`colors.*`) so every theme, including light ones, renders it correctly.",
    },
  },
  create(context) {
    const allow = new Set((context.options[0] && context.options[0].allowProperties) || []);
    const check = (node, value) => {
      if (typeof value !== "string" || !HEX_COLOR.test(value)) return;
      const parent = node.parent;
      if (parent && parent.type === "Property" && parent.value === node) {
        const key = parent.key.type === "Identifier" ? parent.key.name : parent.key.value;
        if (allow.has(key)) return;
      }
      context.report({ node, messageId: "hex", data: { value } });
    };
    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) check(node, node.quasis[0].value.cooked);
      },
    };
  },
};

module.exports = {
  meta: { name: "budgetark" },
  rules: {
    "no-console-outside-dev": noConsoleOutsideDev,
    "no-hex-color": noHexColor,
  },
};
