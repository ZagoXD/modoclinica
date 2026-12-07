import assert from "node:assert/strict";
import { test } from "vitest";
import {
  checklist,
  notificationLabel,
} from "../src/modules/painel/model/overview";

test("AT-03 os atalhos da configuração apontam para as áreas correspondentes", () => {
  assert.deepEqual(
    checklist.map(({ key, href }) => [key, href]),
    [
      ["units", "/configuracoes/unidades"],
      ["unitHours", "/configuracoes/unidades"],
      ["dentists", "/equipe"],
      ["procedures", "/catalogo"],
    ],
  );
});

test("AT-04 estados conhecidos são traduzidos e eventos novos continuam legíveis", () => {
  assert.equal(notificationLabel("rescheduled"), "Consulta remarcada");
  assert.equal(notificationLabel("Novo aviso"), "Novo aviso");
});

test("BIL-05 apresenta os três avisos de vencimento e carência", () => {
  assert.match(notificationLabel("billing_grace_0"), /vence hoje/);
  assert.match(notificationLabel("billing_grace_3"), /três dias/);
  assert.match(notificationLabel("billing_grace_7"), /Último dia de carência/);
});
