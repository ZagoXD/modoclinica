import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ProtocolActions } from "./protocol-actions";
import type { Protocol } from "../model/protocols";
const request: Protocol = {
  id: "protocolo-qa",
  kind: "access",
  status: "open",
  resolution: null,
  createdAt: "2026-03-10T12:00:00Z",
};

const meta = preview.meta({
  title: "Componentes de domínio/Privacidade/Ações do protocolo",
  component: ProtocolActions,
});

export const AguardandoIdentidade = meta.story({
  args: { request, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", {
        name: "Identidade ou representação conferida",
      }),
    ).toBeRequired();
    await expect(
      canvas.queryByRole("button", { name: "Preparar exportação" }),
    ).toBeNull();
  },
});
export const IdentidadeVerificada = meta.story({
  args: { request: { ...request, status: "verified" }, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Preparar exportação" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Baixar exportação" }),
    ).toBeNull();
  },
});
