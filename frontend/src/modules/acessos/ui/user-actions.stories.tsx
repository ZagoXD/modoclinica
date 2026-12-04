import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { UserActions } from "./user-actions";
import type { User } from "../model/users";
const user: User = {
  id: "recepcao-qa",
  displayName: "Recepção QA",
  email: "recepcao@example.test",
  role: "reception",
  dentistId: null,
  active: true,
  pendingInvite: true,
  notesAccess: false,
};

const meta = preview.meta({
  title: "Componentes de domínio/Acessos/Ações da conta",
  component: UserActions,
});

export const ConvitePendente = meta.story({
  args: { user, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Reenviar convite" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Desativar acesso" }),
    ).toBeVisible();
  },
});
export const ContaInativa = meta.story({
  args: { user: { ...user, active: false }, reload: fn() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Reativar acesso" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Reenviar convite" }),
    ).toBeNull();
  },
});
