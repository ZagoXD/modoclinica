import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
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

export const AvisosDeCarencia = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    const items = [0, 3, 7].map((day) => ({
      id: 100 + day,
      kind: "billing_grace_" + day,
      createdAt: "2026-03-" + (10 + day) + "T13:00:00Z",
      readAt: null as string | null,
    }));
    msw.use(
      http.get("/api/v1/notifications", () => HttpResponse.json(items)),
      http.put("/api/v1/notifications/107/read", () => {
        items[2].readAt = "2026-03-17T13:05:00Z";
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/vence hoje/)).toBeVisible();
    await expect(canvas.getByText(/em atraso há três dias/)).toBeVisible();
    const label = /Último dia de carência/;
    const lastDay = () => within(canvas.getByText(label).closest("li")!);
    await userEvent.click(
      lastDay().getByRole("button", { name: "Marcar como lida" }),
    );
    await expect(await canvas.findByText("Lida")).toBeVisible();
    await expect(lastDay().getByText("Lida")).toBeVisible();
  },
});
