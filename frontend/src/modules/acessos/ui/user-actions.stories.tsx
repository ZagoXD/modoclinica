import { http, HttpResponse } from "msw";
import { expect, fn, userEvent } from "storybook/test";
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
const base = `/api/v1/clinic/users/${user.id}`;

const meta = preview.meta({
  title: "Componentes de domínio/Acessos/Ações da conta",
  component: UserActions,
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(
        `${base}/reissue`,
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.put(`${base}/active`, () => new HttpResponse(null, { status: 204 })),
      http.put(
        `${base}/notes-access`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
  },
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

export const ReenviarConvite = meta.story({
  args: { user, reload: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Reenviar convite" }),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(args.reload).not.toHaveBeenCalled();
  },
});

export const RevogarNotas = meta.story({
  args: {
    user: { ...user, pendingInvite: false, notesAccess: true },
    reload: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.put(`${base}/notes-access`, async ({ request }) => {
        await expect(await request.json()).toEqual({ value: false });
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Revogar acesso a notas" }),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(args.reload).toHaveBeenCalledOnce();
  },
});
