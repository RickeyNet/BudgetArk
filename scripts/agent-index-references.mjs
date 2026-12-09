// BudgetArk - Symbol reference lookup
// Bind the repository's source in memory on demand. Comparing TypeScript
// symbols follows renamed imports and re-exports without matching unrelated
// identifiers that happen to have the same spelling.
import ts from "typescript";
import { resolveRelative } from "./agent-index-modules.mjs";

// Files that can bind the symbol: they spell its name, or a name it was
// renamed to (`X as Y`, followed until nothing new turns up), or re-export a
// whole module. A default export can be imported under any name, so it keeps
// every file. Binding only these cuts a lookup's binding time by about 4x.
function candidateFiles(sources, files, definitions, query) {
  if (definitions.some((def) => def.exports.includes(`${query} (default)`))) return files;
  const names = new Set([query]);
  const picked = new Set([...definitions.map((def) => def.path)]);
  for (const p of files) if (/\bexport\s*\*/.test(sources.get(p))) picked.add(p);
  for (let grew = true; grew;) {
    grew = false;
    const word = new RegExp(`\\b(?:${[...names].join("|")})\\b`);
    for (const p of files) {
      const text = sources.get(p);
      if (!picked.has(p) && word.test(text)) {
        picked.add(p);
        grew = true;
      }
      if (!picked.has(p)) continue;
      for (const m of text.matchAll(/\b(\w+)\s+as\s+(\w+)/g)) {
        if (names.has(m[1]) && !names.has(m[2])) {
          names.add(m[2]);
          grew = true;
        }
      }
    }
  }
  return picked;
}

export function symbolReferences(sources, definitions, query, platform) {
  const all = new Set([...sources.keys()].filter((p) => /\.(?:[cm]?js|tsx?)$/.test(p)));
  const paths = candidateFiles(sources, all, definitions, query);
  const options = { allowJs: true, jsx: ts.JsxEmit.Preserve, noLib: true, types: [], module: ts.ModuleKind.ESNext };
  const host = {
    ...ts.createCompilerHost(options),
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (p) => p,
    getSourceFile(file) {
      const text = sources.get(file.slice(1));
      return text === undefined ? undefined : ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    },
    resolveModuleNames(names, file) {
      return names.map((name) => {
        if (!name.startsWith(".")) return undefined;
        const target = resolveRelative(file.slice(1), name, paths).find((t) => !t.platform || t.platform === platform);
        return target && { resolvedFileName: `/${target.path}` };
      });
    },
  };
  const program = ts.createProgram([...paths].map((p) => `/${p}`), options, host);
  const checker = program.getTypeChecker();
  const wanted = new Map();
  const results = new Map();
  for (const def of definitions) {
    const tree = program.getSourceFile(`/${def.path}`);
    const module = tree && checker.getSymbolAtLocation(tree);
    const name = def.exports.includes(`${query} (default)`) ? "default" : query;
    const symbol = module && checker.getExportsOfModule(module).find((s) => s.name === name);
    const decl = symbol?.declarations?.[0];
    const location = decl ? `${def.path}:${tree.getLineAndCharacterOfPosition(decl.getStart(tree)).line + 1}` : def.path;
    results.set(def.path, { location, references: new Set() });
    if (symbol) wanted.set(symbol, def.path);
  }

  function* origins(symbol) {
    const seen = new Set();
    while (symbol && !seen.has(symbol)) {
      if (wanted.has(symbol)) yield wanted.get(symbol);
      if (!(symbol.flags & ts.SymbolFlags.Alias)) break;
      seen.add(symbol);
      symbol = checker.getImmediateAliasedSymbol(symbol);
    }
  }

  for (const tree of program.getSourceFiles()) {
    const file = tree.fileName.slice(1);
    if (!paths.has(file)) continue;
    // Imports bind names; report the lines that actually use those names.
    const candidates = new Set([query]);
    for (const stmt of tree.statements) {
      if (!ts.isImportDeclaration(stmt) || !stmt.importClause) continue;
      const { name, namedBindings } = stmt.importClause;
      if (name) candidates.add(name.text);
      if (namedBindings && ts.isNamedImports(namedBindings)) {
        for (const spec of namedBindings.elements) candidates.add(spec.name.text);
      }
    }
    function visit(node) {
      if (ts.isImportDeclaration(node)) return;
      if (ts.isIdentifier(node) && (candidates.has(node.text) || ts.isPropertyAccessExpression(node.parent)
        || ts.isExportSpecifier(node.parent))) {
        let sym = checker.getSymbolAtLocation(node);
        if (ts.isShorthandPropertyAssignment(node.parent)) sym = checker.getShorthandAssignmentValueSymbol(node.parent);
        for (const def of origins(sym)) {
          if (file === def) continue;
          const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
          const typeOnly = ts.isPartOfTypeNode(node) || !!ts.findAncestor(node, ts.isTypeQueryNode)
            || !!ts.findAncestor(node, ts.isTypeOnlyImportOrExportDeclaration)
            || (ts.isExportSpecifier(node.parent) && !((sym.flags & ts.SymbolFlags.Alias
              ? checker.getAliasedSymbol(sym) : sym).flags & ts.SymbolFlags.Value));
          results.get(def).references.add(`${file}:${line} (${typeOnly ? "type" : "runtime"})`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return results;
}
