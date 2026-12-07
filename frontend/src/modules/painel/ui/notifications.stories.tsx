import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Notifications } from "./notifications";

/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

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
    const label = await canvas.findByText("Consulta confirmada");
    await shown(label);
    // A data da notificação acompanha o tipo, logo abaixo dele.
    await expect(label.nextElementSibling).toHaveTextContent(/\d{2}:\d{2}/);
    await shown(canvas.getByRole("button", { name: "Marcar como lida" }));
  },
});

export const MarcarLeitura = ConfirmacaoPendente.extend({
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Marcar como lida" }),
    );
    await shown(await canvas.findByText("Lida"));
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
    await shown(await canvas.findByText("Nenhuma notificação."));
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});
export const CaixaVazia = meta.story({
  args: { zone: "America/Sao_Paulo" },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/notifications", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await shown(await canvas.findByText("Nenhuma notificação."));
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
    await shown(await canvas.findByText(/vence hoje/));
    await shown(canvas.getByText(/em atraso há três dias/));
    const label = /Último dia de carência/;
    const lastDay = () => within(canvas.getByText(label).closest("li")!);
    await userEvent.click(
      lastDay().getByRole("button", { name: "Marcar como lida" }),
    );
    await shown(await canvas.findByText("Lida"));
    await shown(lastDay().getByText("Lida"));
  },
});
