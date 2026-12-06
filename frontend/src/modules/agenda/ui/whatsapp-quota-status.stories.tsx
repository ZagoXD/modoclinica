import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WhatsAppQuotaStatus } from "./whatsapp-quota-status";

const meta = preview.meta({
  title: "Módulos/Franquia de WhatsApp",
  component: WhatsAppQuotaStatus,
});
const endpoint = "/api/v1/clinic/whatsapp/quota";
const normal = {
  id: "10000000-0000-4000-8000-000000000198",
  startsAt: "2026-12-01T00:00:00Z",
  endsAt: "2027-01-01T00:00:00Z",
  capacity: 300,
  reserved: 10,
  available: 290,
  pendingReview: 0,
  accepted: 10,
  paused: false,
  alert: "normal",
};

export const RecuperaConsulta = meta.story({
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      http.get(endpoint, async () => {
        await delay(200);
        return ++attempts === 1
          ? HttpResponse.json(
              { title: "Franquia indisponível." },
              { status: 503 },
            )
          : HttpResponse.json([normal]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Carregando franquia do WhatsApp…"),
    ).toBeVisible();
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Franquia indisponível.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar franquia" }),
    );
    await expect(
      await canvas.findByText("290 de 300 envios disponíveis"),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const AproximaDoLimite = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json([
          {
            ...normal,
            reserved: 240,
            available: 60,
            pendingReview: 2,
            accepted: 238,
            alert: "near_limit",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/atingiu 80%/)).toBeVisible();
    await expect(canvas.getByText("Envios em revisão: 2")).toBeVisible();
  },
});

export const LimiteAtingido = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json([
          {
            ...normal,
            reserved: 300,
            available: 0,
            accepted: 300,
            alert: "limit",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Franquia esgotada/),
    ).toHaveTextContent("Use o canal de atendimento da clínica.");
  },
});

export const OperacaoPausada = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, () =>
        HttpResponse.json([{ ...normal, paused: true }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Automações pausadas/)).toBeVisible();
  },
});

export const SemCicloVigente = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, async () => {
        await delay(200);
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Carregando franquia do WhatsApp…"),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        canvas.queryByRole("heading", { name: "Franquia de WhatsApp" }),
      ).toBeNull(),
    );
  },
});

export const AmbienteSemSimulador = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(endpoint, async () => {
        await delay(200);
        return new HttpResponse(null, { status: 404 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Carregando franquia do WhatsApp…"),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        canvas.queryByRole("heading", { name: "Franquia de WhatsApp" }),
      ).toBeNull(),
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});
