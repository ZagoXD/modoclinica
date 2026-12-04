import assert from "node:assert/strict";
import { test } from "vitest";
import {
  canEditPatient,
  canReadNotes,
  noteOptions,
  patientSavedMessage,
} from "../src/modules/pacientes/model/permissions";
import {
  patientHistoryQuery,
  patientListQuery,
} from "../src/modules/pacientes/model/queries";

test("PA-05 e PA-09 permissões preservam escrita e concessão de notas", () => {
  const reception = { id: "autor-qa", role: "reception", notesAccess: false };
  const admin = { ...reception, role: "admin" };
  const dentist = { ...reception, role: "dentist" };
  assert.equal(canEditPatient(dentist, true), false);
  assert.equal(canEditPatient(reception, true), true);
  assert.equal(canEditPatient(admin, false), false);
  assert.equal(canReadNotes(reception), false);
  assert.equal(canReadNotes({ ...reception, notesAccess: true }), true);
  assert.equal(canReadNotes(dentist), true);
  assert.equal(canReadNotes(admin), true);
  assert.match(
    patientSavedMessage(true),
    /telefone também está em outro cadastro/,
  );
  assert.equal(patientSavedMessage(false), "Paciente salvo.");
});

test("PA-10 só notas originais e permitidas são opções para um adendo", () => {
  const author = { id: "autor-qa", role: "dentist" };
  const entries = [
    { id: "1", authorId: author.id, parentId: null, body: "a".repeat(72) },
    { id: "2", authorId: "outro", parentId: null, body: "Nota de outro autor" },
    { id: "3", authorId: author.id, parentId: "1", body: "Adendo" },
  ];
  assert.deepEqual(noteOptions(undefined, author), []);
  assert.deepEqual(noteOptions(entries, author), [
    { value: "1", label: "a".repeat(70) },
  ]);
  assert.deepEqual(
    noteOptions(entries, { ...author, role: "admin" }).map(
      (item) => item.value,
    ),
    ["1", "2"],
  );
});

test("PA-01 e PA-03 lista e busca preservam paginação e dentista", () => {
  assert.deepEqual(patientListQuery("", 0, ""), { path: "/patients?offset=0" });
  assert.deepEqual(patientListQuery("", 50, "dentista"), {
    path: "/patients?offset=50&dentistId=dentista",
  });
  assert.deepEqual(patientListQuery("busca", 0, ""), {
    path: "/patients/search",
    body: { search: "busca", offset: 0, dentistId: null },
  });
  assert.deepEqual(patientListQuery("busca", 50, "dentista"), {
    path: "/patients/search",
    body: { search: "busca", offset: 50, dentistId: "dentista" },
  });
});

test("PA-04 histórico cruza a meia-noite no fuso da clínica", () => {
  const zone = "America/Sao_Paulo";
  assert.equal(patientHistoryQuery("paciente", "", zone), null);
  const query = new URL(
    patientHistoryQuery("paciente", "2026-12-31", zone),
    "https://local.example.test",
  ).searchParams;
  assert.equal(query.get("patientId"), "paciente");
  assert.equal(query.get("from"), "2026-12-31T03:00:00.000Z");
  assert.equal(query.get("until"), "2027-01-01T03:00:00.000Z");
});
