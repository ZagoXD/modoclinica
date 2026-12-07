import assert from "node:assert/strict";
import { test } from "vitest";
import {
  linePayload,
  tablePayload,
} from "../src/modules/catalogo/model/catalog";

test("PC-11 tabela envia apenas o identificador do seu escopo", () => {
  const data = new FormData();
  data.set("name", "Tabela QA");
  data.set("active", "on");
  const targets = { unit: "unitId", dentist: "dentistId", insurance: "planId" };
  for (const target of Object.values(targets)) data.set(target, target + "-qa");
  for (const scope of ["clinic", ...Object.keys(targets)]) {
    data.set("scope", scope);
    const expected = Object.fromEntries(
      Object.values(targets).map((field) => [
        field,
        targets[scope] === field ? field + "-qa" : null,
      ]),
    );
    assert.deepEqual(tablePayload(data), {
      name: "Tabela QA",
      active: true,
      scope,
      ...expected,
    });
  }
});

test("PC-14 tarifa zero e duração alternativa são preservadas", () => {
  const data = new FormData();
  data.set("amount", "0");
  assert.deepEqual(linePayload(data), {
    amount: 0,
    duration: null,
    active: false,
  });
  data.set("duration", "45");
  data.set("active", "on");
  assert.deepEqual(linePayload(data), {
    amount: 0,
    duration: 45,
    active: true,
  });
});
