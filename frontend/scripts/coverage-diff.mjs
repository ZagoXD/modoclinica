// Cobertura de linhas e caminhos de decisão alterados desde a base do PR.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const threshold = 95;

/** Linhas acrescentadas ou alteradas por arquivo, a partir de `git diff -U0`. */
export function changedLines(diff) {
  const files = new Map();
  let current = null;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const target = line.slice(4).trim();
      current = target === "/dev/null" ? null : target.replace(/^b\//, "");
      if (current && !files.has(current)) files.set(current, new Set());
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk && current) {
      const start = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      for (let offset = 0; offset < count; offset++)
        files.get(current).add(start + offset);
    }
  }
  return files;
}

/** Cruza as linhas alteradas com o coverage-final.json (formato Istanbul). */
export function measure(coverage, changed, root) {
  const result = { covered: 0, total: 0, missed: [] };
  for (const [file, data] of Object.entries(coverage)) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    const lines = changed.get(relative);
    if (!lines) continue;
    const hits = new Map();
    for (const [id, location] of Object.entries(data.statementMap)) {
      const line = location.start.line;
      hits.set(line, Math.max(hits.get(line) ?? 0, data.s[id]));
    }
    for (const line of [...lines].sort((a, b) => a - b)) {
      if (!hits.has(line)) continue;
      result.total++;
      if (hits.get(line) > 0) result.covered++;
      else result.missed.push(relative + ":" + line);
    }
  }
  return result;
}

/** Uma decisão alterada exige evidência para cada caminho associado. */
export function measureBranches(coverage, changed, root) {
  const result = { covered: 0, total: 0, missed: [] };
  for (const [file, data] of Object.entries(coverage)) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    const lines = changed.get(relative);
    if (!lines) continue;
    for (const [id, branch] of Object.entries(data.branchMap ?? {})) {
      const decisionChanged = lines.has(branch.loc.start.line);
      branch.locations.forEach((location, index) => {
        const line = location.start.line ?? branch.loc.start.line;
        if (!decisionChanged && !lines.has(line)) return;
        result.total++;
        if (data.b[id][index] > 0) result.covered++;
        else result.missed.push(`${relative}:${line} (ramo ${index + 1})`);
      });
    }
  }
  return result;
}

function check(metric, { covered, total, missed }, base) {
  if (total === 0) {
    console.log(`Sem ${metric} executáveis sob o gate desde ${base}.`);
    return;
  }
  const percent = (covered / total) * 100;
  console.log(
    `${metric} sob o gate: ${covered}/${total} cobertos (${percent.toFixed(2)}%), mínimo ${threshold}%.`,
  );
  for (const item of missed) console.log("  sem cobertura: " + item);
  if (covered * 100 < total * threshold) process.exitCode = 1;
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function main() {
  const base = process.env.COVERAGE_BASE || "origin/main";
  const root = git("rev-parse", "--show-toplevel");
  const from = git("merge-base", base, "HEAD");
  const diff = git(
    "-C",
    root,
    "diff",
    "-U0",
    "--no-color",
    "--no-ext-diff",
    from,
    "--",
    "frontend/src",
  );
  const coverage = JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, "../coverage/coverage-final.json"),
      "utf8",
    ),
  );
  const changed = changedLines(diff);
  check("Linhas alteradas", measure(coverage, changed, root), base);
  check(
    "Ramificações alteradas",
    measureBranches(coverage, changed, root),
    base,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
