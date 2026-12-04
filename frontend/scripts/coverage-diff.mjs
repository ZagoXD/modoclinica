// Cobertura das linhas alteradas: compara o diff com a base do PR e exige 95% das linhas
// executáveis alteradas em arquivos sob o gate (docs/plano-frontend-modoclinica.md).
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
  const { covered, total, missed } = measure(
    coverage,
    changedLines(diff),
    root,
  );
  if (total === 0) {
    console.log(`Nenhuma linha executável alterada sob o gate desde ${base}.`);
    return;
  }
  const percent = (covered / total) * 100;
  console.log(
    `Linhas alteradas sob o gate: ${covered}/${total} cobertas (${percent.toFixed(2)}%), mínimo ${threshold}%.`,
  );
  for (const item of missed) console.log("  sem cobertura: " + item);
  if (percent < threshold) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
