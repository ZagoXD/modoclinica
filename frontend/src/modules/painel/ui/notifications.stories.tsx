import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Notifications } from "./notifications";

const meta = preview.meta({
  title: "Componentes de domínio/Painel/Notificações",
  component: Notifications,
});

export const ConfirmacaoPendente = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    let readAt: string | null = null;
    msw.use(
      http.get("/api/v1/notifications", () =>
        HttpResponse.json([
          {
            id: 17,
            appointmentId: "consulta-qa",
            kind: "confirm",
            createdAt: "2026-03-10T13:00:00Z",
            readAt,
          },
        ]),
      ),
      http.put("/api/v1/notifications/17/read", () => {
        readAt = "2026-03-10T13:05:00Z";
        return new HttpResponse(null, { status: 204 });
      }),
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

export const MarcarLeitura = ConfirmacaoPendente.extend({
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Marcar como lida" }),
    );
    await expect(await canvas.findByText("Lida")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Marcar como lida" }),
    ).toBeNull();
  },
});

export const ErroSimuladoERecuperacao = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    let available = false;
    msw.use(
      http.get("/api/v1/notifications", () => {
        if (available) return HttpResponse.json([]);
        available = true;
        return HttpResponse.json(
          { title: "Avisos indisponíveis." },
          { status: 503 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Avisos indisponíveis.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await expect(await canvas.findByText("Nenhuma notificação.")).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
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
