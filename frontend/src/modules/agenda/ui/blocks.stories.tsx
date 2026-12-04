import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Blocks } from "./blocks";
import type { Actor } from "@/shared/api";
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
});

export const AgendaSemBloqueios = meta.story({
  args: {
    actor,
    day: "2099-03-10",
    zone: "America/Sao_Paulo",
    units: [{ id: "unidade-qa", name: "Unidade Centro", active: true }],
    writable: true,
  },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/schedule-blocks", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem bloqueios neste dia."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Bloquear horário" }),
    ).toBeEnabled();
  },
});
