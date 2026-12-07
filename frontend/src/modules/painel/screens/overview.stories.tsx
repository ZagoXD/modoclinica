import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Dashboard } from "@/shared/api";
import { Overview } from "./overview";

const summary: Dashboard = {
  clinic: "Clínica de exemplo",
  timeZone: "America/Sao_Paulo",
  billing: {
    code: "active",
    canOperate: true,
    daysOverdue: 0,
    showNotice: false,
  },
  metrics: { today: 1, pending: 0, patients: 8, dentists: 3, procedures: 4 },
  setup: { units: true, unitHours: false, dentists: true, procedures: false },
  appointments: [
    {
      id: "consulta-qa",
      start: "2026-03-10T13:00:00Z",
      end: "2026-03-10T13:30:00Z",
      status: "confirmed",
      unit: "Unidade Centro",
      dentist: "Dentista QA",
      patient: "Paciente QA",
    },
  ],
};
/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({ title: "Módulos/Painel", component: Overview });
const notice = {
  id: 17,
  appointmentId: "consulta-qa",
  kind: "confirm",
  createdAt: summary.appointments[0].start,
};

export const ConfiguracaoConcluida = meta.story({
  args: {
    summary: {
      ...summary,
      metrics: {
        today: 0,
        pending: 0,
        patients: 0,
        dentists: 0,
        procedures: 0,
      },
      setup: { units: true, unitHours: true, dentists: true, procedures: true },
      appointments: [],
    },
  },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/notifications", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    const setup = canvas.getByRole("region", { name: "Primeiros passos" });
    await expect(setup).toHaveTextContent("4 de 4");
    await expect(
      within(setup).getByRole("progressbar", { name: "Configuração inicial" }),
    ).toHaveAttribute("aria-valuenow", "4");
    await expect(setup).toHaveTextContent(/concluído/i);
    await expect(setup).not.toHaveTextContent(/pendente/i);
    await expect(within(setup).queryByRole("link")).toBeNull();
    await shown(canvas.getByText("Nenhuma consulta hoje."));
    await shown(await canvas.findByText("Nenhuma notificação."));
  },
});

export const PainelDaClinica = meta.story({
  name: "AT-03 a AT-05 painel da clínica e leitura de notificação",
  args: { summary },
  beforeEach: ({ msw }) => {
    let readAt: string | null = null;
    msw.use(
      http.get("/api/v1/notifications", async () => {
        await delay(100);
        return HttpResponse.json([{ ...notice, readAt }]);
      }),
      http.put("/api/v1/notifications/17/read", () => {
        readAt = notice.createdAt;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const today = within(
      canvas.getByRole("region", { name: "Consultas de hoje" }),
    );
    const [visit] = today.getAllByRole("listitem");
    await shown(within(visit).getByText("Paciente QA"));
    await expect(visit).toHaveTextContent("Dentista QA, Unidade Centro");
    await expect(visit).toHaveTextContent("Confirmada");
    await expect(
      today.getByRole("link", { name: "Abrir agenda" }),
    ).toHaveAttribute("href", "/agenda");
    const setup = canvas.getByRole("region", { name: "Primeiros passos" });
    await expect(setup).toHaveTextContent("2 de 4");
    await expect(
      within(setup).getByRole("progressbar", { name: "Configuração inicial" }),
    ).toHaveAttribute("aria-valuenow", "2");
    await expect(setup).toHaveTextContent(/pendente/i);
    await expect(setup).toHaveTextContent(/concluído/i);
    // Só os passos pendentes levam à configuração correspondente.
    await expect(
      within(setup).getByRole("link", { name: "Configurar Expediente" }),
    ).toHaveAttribute("href", "/configuracoes/unidades");
    await expect(
      within(setup).getByRole("link", { name: "Configurar Procedimentos" }),
    ).toHaveAttribute("href", "/catalogo");
    await expect(
      within(setup).queryByRole("link", { name: "Configurar Unidades" }),
    ).toBeNull();
    await shown(await canvas.findByText("Consulta confirmada"));
    await userEvent.click(
      canvas.getByRole("button", { name: "Marcar como lida" }),
    );
    await shown(await canvas.findByText("Lida"));
    await expect(
      canvas.queryByRole("button", { name: "Marcar como lida" }),
    ).toBeNull();
  },
});

export const AgendaVazia = meta.story({
  name: "UI-03 dentista sem consultas, erro temporário e reenvio",
  args: { summary: { ...summary, setup: null, appointments: [] } },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    let first = true;
    msw.use(
      http.get("/api/v1/notifications", () => {
        if (first) {
          first = false;
          return HttpResponse.json(
            { title: "Notificações indisponíveis" },
            { status: 503 },
          );
        }
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await shown(canvas.getByText("Nenhuma consulta hoje."));
    await expect(
      canvas.queryByRole("region", { name: "Primeiros passos" }),
    ).toBeNull();
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent(
        "Notificações indisponíveis",
      ),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await shown(await canvas.findByText("Nenhuma notificação."));
  },
});
