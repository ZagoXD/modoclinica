import { http, HttpResponse } from "msw";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Booking } from "./booking";

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Formulário de consulta",
  component: Booking,
});

export const NovaConsulta = meta.story({
  args: {
    day: "2099-03-10",
    zone: "America/Sao_Paulo",
    dentists: [{ id: "dentista-qa", name: "Dentista QA", state: "active" }],
    units: [{ id: "unidade-qa", name: "Unidade Centro", active: true }],
    procedures: [{ id: "procedimento-qa", name: "Avaliação", active: true }],
    onSaved: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/patients", () =>
        HttpResponse.json([
          {
            id: "paciente-qa",
            name: "Paciente QA",
            dentistId: "dentista-qa",
            state: "active",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Consultar horários e preço" }),
    ).toBeDisabled();
    await userEvent.selectOptions(
      canvas.getByRole("combobox", { name: "Dentista da consulta" }),
      "dentista-qa",
    );
    await expect(
      await canvas.findByRole("option", { name: "Paciente QA" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Consultar horários e preço" }),
    ).toBeEnabled();
  },
});
