// BudgetArk - Workflow command references
// Read Actions step commands as data. Follow literal npm script names through
// their own package.json, including nested scripts; never execute shell text.
import path from "node:path";
import { JSON_SCHEMA, load } from "js-yaml";

export function workflowCommands(source, packages, files) {
  const workflow = load(source, { schema: JSON_SCHEMA });
  const results = new Map();
  function record(chain, target) {
    const label = chain.join(" → ");
    results.set(label, { label, target });
  }
  function follow(text, dir, chain, seen) {
    for (const chunk of text.split(/(?:&&|\|\||;|\n)/)) {
      const command = chunk.trim();
      const script = /^npm\s+(?:run(?:-script)?\s+([\w:-]+)|(test|start))(?=\s|$)/.exec(command);
      if (script) {
        const name = script[1] ?? script[2];
        const manifest = path.posix.join(dir, "package.json");
        const next = [...chain, `${manifest}#${name}`];
        record(next);
        const body = packages.get(manifest)?.[name];
        if (body && !seen.has(name)) follow(body, dir, next, new Set([...seen, name]));
        continue;
      }
      const node = /^node\s+(?:--[\w-]+\s+)*["']?([\w./-]+\.(?:[cm]?js|ts))(?=["'\s]|$)/.exec(command);
      if (node) {
        const target = path.posix.normalize(path.posix.join(dir, node[1]));
        if (files.has(target)) record([...chain, target], target);
      }
    }
  }
  for (const job of Object.values(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (typeof step.run !== "string") continue;
      const dir = step["working-directory"] ?? job.defaults?.run?.["working-directory"]
        ?? workflow.defaults?.run?.["working-directory"] ?? ".";
      const matrix = /\$\{\{\s*matrix\.(\w+)\s*\}\}/.exec(step.run);
      if (matrix) {
        const axes = job.strategy?.matrix ?? {};
        const values = [...(axes[matrix[1]] ?? []), ...(axes.include ?? []).map((row) => row[matrix[1]])];
        for (const value of values) {
          if (typeof value === "string") follow(step.run.replace(matrix[0], value), dir, [], new Set());
        }
      } else follow(step.run, dir, [], new Set());
    }
  }
  return [...results.values()];
}
