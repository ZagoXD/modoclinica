import { test } from "vitest";
import assert from "node:assert/strict";
import { panelArea, panelNavigation } from "../src/shared/auth/areas";

const clinical = ["/painel", "/agenda", "/cadastros"];
const team = ["/equipe", "/catalogo", "/configuracoes"];

for (const [role, links] of Object.entries({
  admin: [...clinical, ...team, "/acessos", "/governanca"],
  reception: [...clinical, ...team],
  dentist: clinical,
  operator: ["/operacao"],
})) {
  test(`UI-05 navegação do perfil ${role}`, () => {
    assert.deepEqual(
      panelNavigation(role).map(({ href }) => href),
      [...links, "/conta"],
    );
  });
}

test("UI-03 preserva a entrada do operador na página de operação", () => {
  assert.equal(panelArea("/painel", "operator"), "operacao");
  assert.equal(panelArea("/operacao", "operator"), "operacao");
  assert.equal(panelArea("/painel", "admin"), "painel");
});
