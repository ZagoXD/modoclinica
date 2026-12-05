import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { History } from "./history";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Histórico de consultas",
  component: History,
  args: {
    zone: "America/Sao_Paulo",
    patient: {
      id: "paciente-qa",
      dentistId: "dentista-qa",
      name: "Paciente QA",
      ageGroup: "adult",
      state: "active",
      cpfMasked: null,
      phone: null,
      email: null,
      whatsApp: false,
      planId: null,
    },
  },
});

export const SemConsultaNoDia = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/appointments", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem consultas nesta data."),
    ).toBeVisible();
    await expect(canvas.getByLabelText("Data do histórico")).toBeVisible();
  },
});

export const ConsultasAoTrocarData = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/appointments", ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (
          query.get("patientId") !== "paciente-qa" ||
          !query.get("from")?.startsWith("2099-03-10")
        )
          return HttpResponse.json([]);
        return HttpResponse.json([
          {
            id: "consulta-qa",
            start: "2099-03-10T13:00:00Z",
            procedureName: "Avaliação",
            status: "confirmed",
          },
        ]);
      }),
    );
  },
  play: async ({ canvas }) => {
    const day = canvas.getByLabelText("Data do histórico");
    await userEvent.clear(day);
    await userEvent.type(day, "2099-03-10");
    await expect(
      await within(await canvas.findByRole("list")).findByText(/Avaliação/),
    ).toBeVisible();
    await expect(canvas.getByText("Confirmada")).toBeVisible();
  },
});

export const FalhaSimuladaAoConsultarHistorico = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/appointments", ({ request }) => {
        const from = new URL(request.url).searchParams.get("from");
        if (from?.startsWith("2099-03-10")) return HttpResponse.json([]);
        return HttpResponse.json(
          { title: "Histórico indisponível para esta data." },
          { status: 503 },
        );
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Histórico indisponível para esta data.",
    );
    const day = canvas.getByLabelText("Data do histórico");
    await userEvent.clear(day);
    await userEvent.type(day, "2099-03-10");
    await expect(
      await canvas.findByText("Sem consultas nesta data."),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});
