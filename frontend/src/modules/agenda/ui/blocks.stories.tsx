import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Blocks } from "./blocks";
import type { Actor, ApiSchema } from "@/shared/api";
const actor: Actor = {
  id: "conta-qa",
  role: "dentist",
  clinicId: "clinica-qa",
  dentistId: "dentista-qa",
  notesAccess: false,
};

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Bloqueios",
  component: Blocks,
  args: {
    actor,
    day: "2099-03-10",
    zone: "America/Sao_Paulo",
    units: [{ id: "unidade-qa", name: "Unidade Centro", active: true }],
    writable: true,
  },
  beforeEach: ({ msw }) => {
    let stored: ApiSchema<"ScheduleBlock"> | undefined;
    msw.use(
      http.get("/api/v1/schedule-blocks", () =>
        HttpResponse.json(stored ? [stored] : []),
      ),
      http.post("/api/v1/schedule-blocks", async ({ request }) => {
        const input = (await request.json()) as ApiSchema<"BlockInput">;
        stored = {
          id: "bloqueio-qa",
          dentistId: actor.dentistId!,
          unitId: input.unitId ?? null,
          start: input.start!,
          end: input.end!,
          reason: input.reason!,
        };
        return HttpResponse.json({ id: stored.id }, { status: 201 });
      }),
      http.delete("/api/v1/schedule-blocks/bloqueio-qa", () => {
        stored = undefined;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
});

export const AgendaSemBloqueios = meta.story({
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem bloqueios neste dia."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Bloquear horário" }),
    ).toBeEnabled();
  },
});

export const CriarBloqueioGlobal = meta.story({
  play: async ({ canvas }) => {
    await userEvent.type(
      canvas.getByLabelText("Início do bloqueio"),
      "2099-03-10T09:00",
    );
    await userEvent.type(
      canvas.getByLabelText("Fim do bloqueio"),
      "2099-03-10T10:00",
    );
    await userEvent.type(
      canvas.getByLabelText("Motivo do bloqueio"),
      "Reunião da equipe",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Bloquear horário" }),
    );
    await expect(
      await canvas.findByText(/09:00.*Reunião da equipe/),
    ).toBeVisible();
  },
});

export const BloquearELiberarUnidade = meta.story({
  play: async ({ canvas }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText("Unidade (vazio para todas)"),
      "unidade-qa",
    );
    await userEvent.type(
      canvas.getByLabelText("Início do bloqueio"),
      "2099-03-10T09:00",
    );
    await userEvent.type(
      canvas.getByLabelText("Fim do bloqueio"),
      "2099-03-10T10:00",
    );
    await userEvent.type(
      canvas.getByLabelText("Motivo do bloqueio"),
      "Manutenção da sala",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Bloquear horário" }),
    );
    await userEvent.selectOptions(
      await canvas.findByRole("combobox", { name: /^Bloqueio$/ }),
      "bloqueio-qa",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Remover bloqueio" }),
    );
    await expect(
      await canvas.findByText("Sem bloqueios neste dia."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Remover bloqueio" }),
    ).toBeNull();
  },
});

export const Leitura = meta.story({
  args: { writable: false },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem bloqueios neste dia."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Bloquear horário" }),
    ).toBeNull();
    await expect(canvas.queryByLabelText("Dentista do bloqueio")).toBeNull();
  },
});
