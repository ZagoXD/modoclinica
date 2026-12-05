import assert from "node:assert/strict";
import path from "node:path";
import {
  browserConsoleFailure,
  validateCatalog,
  validateExecution,
} from "../scripts/storybook-catalog.mjs";
import { test } from "./support.mjs";

const story = { id: "input--vazio", type: "story", tags: ["test", "play-fn"] };
const manifest = [
  { story: story.id, cases: ["vazio", "placeholder"], width: 360 },
];
const index = { entries: { [story.id]: story } };

test("reconcilia os casos com a story do build e o viewport registrado", () => {
  assert.deepEqual(validateCatalog(index, manifest), [
    { ...story, cases: ["vazio", "placeholder"], width: 360 },
  ]);
  assert.throws(() => validateCatalog(index, []), /Stories sem casos/);
  assert.throws(
    () => validateCatalog(index, [...manifest, ...manifest]),
    /Story duplicada/,
  );
  assert.throws(
    () => validateCatalog(index, [{ story: "removida", cases: ["vazio"] }]),
    /Story ausente/,
  );
  assert.throws(
    () =>
      validateCatalog(
        { entries: { [story.id]: { ...story, tags: ["!test"] } } },
        manifest,
      ),
    /Story ignorada/,
  );
});

test("exige que cada entrada tenha uma interação aprovada no relatório, sem aceitar skipped", () => {
  const frontend = path.resolve("frontend-qa");
  const entry = {
    ...story,
    name: "Input vazio",
    importPath: "./src/input.stories.tsx",
  };
  const assertion = { title: "Input vazio", status: "passed" };
  const results = {
    testResults: [
      {
        name: path.join(frontend, entry.importPath),
        assertionResults: [assertion],
      },
    ],
  };
  assert.doesNotThrow(() => validateExecution([entry], results, frontend));
  assertion.status = "skipped";
  assert.throws(
    () => validateExecution([entry], results, frontend),
    /input--vazio/,
  );
});

test("distingue falha de HTTP simulada de erro técnico, mesmo na mesma rota", () => {
  const url = "http://127.0.0.1:6006/api/v1/auth/mfa/verify";
  const expected = new Set([`401 ${url}`]);
  assert.equal(
    browserConsoleFailure(
      "Failed to load resource: the server responded with a status of 401",
      url,
      expected,
    ),
    false,
  );
  assert.equal(
    browserConsoleFailure(
      "[MSW] Error: request without a handler",
      url,
      expected,
    ),
    true,
  );
  assert.equal(
    browserConsoleFailure("TypeError: Erro de renderização", url, expected),
    true,
  );
  assert.equal(
    browserConsoleFailure(
      "Failed to load resource: the server responded with a status of 404",
      url,
      expected,
    ),
    true,
  );
});
