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
