import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { History } from "./history";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Histórico de consultas",
  component: History,
});

export const SemConsultaNoDia = meta.story({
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
