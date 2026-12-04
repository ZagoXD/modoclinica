import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Notifications } from "./notifications";

const meta = preview.meta({
  title: "Componentes de domínio/Painel/Notificações",
  component: Notifications,
});

export const ConfirmacaoPendente = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/notifications", () =>
        HttpResponse.json([
          {
            id: 17,
            appointmentId: "consulta-qa",
            kind: "confirm",
            createdAt: "2026-03-10T13:00:00Z",
            readAt: null,
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/^Consulta confirmada ·/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Marcar como lida" }),
    ).toBeVisible();
  },
});
export const CaixaVazia = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/notifications", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Nenhuma notificação.")).toBeVisible();
  },
});
