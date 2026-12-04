import assert from "node:assert/strict";
import { test } from "vitest";
import { canExport } from "../src/modules/privacidade/model/protocols";
import { simulationInput } from "../src/modules/operacao/model/billing";

test("GV-06 só pedidos de acesso já verificados podem exportar", () => {
  assert.equal(canExport({ status: "open", kind: "access" }), false);
  assert.equal(canExport({ status: "verified", kind: "correction" }), false);
  assert.equal(canExport({ status: "verified", kind: "access" }), true);
});

test("CM-03 mantém o plano quando a simulação omite mudança e exige a clínica", () => {
  const data = new FormData();
  data.set("clinic", "clinica-qa");
  const clinics = [{ id: "clinica-qa", plan: "solo" }];
  assert.throws(
    () => simulationInput(undefined, data, "evento", 1),
    /Selecione a clínica/,
  );
  assert.deepEqual(simulationInput(clinics, data, "evento", 1), {
    clinicId: "clinica-qa",
    payload: {
      eventId: "evento",
      sequence: 1,
      plan: "solo",
      overdueSince: null,
    },
  });
  data.set("plan", "clinic");
  data.set("overdueSince", "2026-03-10");
  assert.deepEqual(simulationInput(clinics, data, "evento", 2).payload, {
    eventId: "evento",
    sequence: 2,
    plan: "clinic",
    overdueSince: "2026-03-10",
  });
});
