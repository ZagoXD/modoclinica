import assert from "node:assert/strict";
import { test } from "vitest";
import {
  bookingSource,
  followingDay,
  schedulePeriod,
  visitActions,
  visitQuery,
} from "../src/modules/agenda/model/schedule";

test("AG-05 período da agenda respeita virada de ano e filtros", () => {
  const zone = "America/Sao_Paulo";
  assert.equal(followingDay("2026-12-31"), "2027-01-01");
  assert.deepEqual(schedulePeriod("2026-12-31", zone), {
    from: "2026-12-31T03:00:00.000Z",
    until: "2027-01-01T03:00:00.000Z",
  });
  const list = new URL(
    visitQuery("2026-12-31", zone, "dentista-qa", "unidade-qa", "confirmed"),
    "https://local.example.test",
  );
  assert.equal(list.searchParams.get("dentistId"), "dentista-qa");
  assert.equal(list.searchParams.get("unitId"), "unidade-qa");
  assert.equal(list.searchParams.get("status"), "confirmed");
  assert.equal(
    new URL(
      visitQuery("2026-12-31", zone, "", "", ""),
      "https://local.example.test",
    ).searchParams.size,
    2,
  );
});

test("AT-02 transições respeitam início da consulta, perfil e restauração", () => {
  const start = "2026-12-04T15:00:00Z";
  const before = Date.parse(start) - 60000;
  const at = Date.parse(start);
  const actions = (status, time, canBook, isAdmin) =>
    visitActions({ status, start }, canBook, isAdmin, time).map(
      ({ value }) => value,
    );
  assert.deepEqual(actions("scheduled", before, true, false), [
    "confirm",
    "cancel",
  ]);
  assert.deepEqual(actions("confirmed", at, false, false), [
    "complete",
    "absent",
  ]);
  assert.deepEqual(actions("cancelled", at, true, true), ["restore"]);
  assert.deepEqual(actions("cancelled", at, true, false), []);
  assert.deepEqual(actions("suspended", at, true, true), []);
  assert.equal(bookingSource("phone"), "Telefone");
  assert.equal(bookingSource("fonte diversa"), "fonte diversa");
});
