import assert from "node:assert/strict";
import path from "node:path";
import { changedLines, measure, threshold } from "../scripts/coverage-diff.mjs";
import { test } from "./support.mjs";

const diff = [
  "diff --git a/frontend/src/shared/api/client.ts b/frontend/src/shared/api/client.ts",
  "--- a/frontend/src/shared/api/client.ts",
  "+++ b/frontend/src/shared/api/client.ts",
  "@@ -3,0 +4,3 @@ export class ApiError extends Error {",
  "+  linha nova",
  "@@ -20 +23 @@",
  "+  linha alterada",
  "@@ -30,2 +32,0 @@",
  "diff --git a/frontend/src/old.ts b/frontend/src/old.ts",
  "--- a/frontend/src/old.ts",
  "+++ /dev/null",
  "@@ -1,4 +0,0 @@",
].join("\n");

test("OP-05 linhas alteradas vêm dos trechos acrescentados do diff", () => {
  const changed = changedLines(diff);
  assert.deepEqual([...changed.keys()], ["frontend/src/shared/api/client.ts"]);
  assert.deepEqual(
    [...changed.get("frontend/src/shared/api/client.ts")],
    [4, 5, 6, 23],
  );
});

const root = path.resolve("repo");
const file = path.join(root, "frontend", "src", "shared", "api", "client.ts");
const coverage = (counts) => ({
  [file]: {
    statementMap: {
      0: { start: { line: 4 }, end: { line: 4 } },
      1: { start: { line: 5 }, end: { line: 6 } },
      2: { start: { line: 5 }, end: { line: 5 } },
      3: { start: { line: 40 }, end: { line: 40 } },
    },
    s: counts,
  },
  [path.join(root, "frontend", "src", "proxy.ts")]: {
    statementMap: { 0: { start: { line: 4 }, end: { line: 4 } } },
    s: { 0: 0 },
  },
});

test("OP-05 mede só linhas executáveis alteradas em arquivos medidos", () => {
  const changed = changedLines(diff);
  assert.deepEqual(
    measure(coverage({ 0: 1, 1: 0, 2: 3, 3: 0 }), changed, root),
    {
      covered: 2,
      total: 2,
      missed: [],
    },
  );
});

test("OP-05 aponta a linha alterada sem execução e fica abaixo do mínimo", () => {
  const result = measure(
    coverage({ 0: 0, 1: 0, 2: 2, 3: 0 }),
    changedLines(diff),
    root,
  );
  assert.deepEqual(result, {
    covered: 1,
    total: 2,
    missed: ["frontend/src/shared/api/client.ts:4"],
  });
  assert.ok((result.covered / result.total) * 100 < threshold);
  assert.equal(threshold, 95);
});
