import { http, HttpResponse } from "msw";
import { expect, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Notes } from "./notes";
import type { Actor } from "@/shared/api";
const actor: Actor = {
  id: "dentista-qa",
  role: "dentist",
  clinicId: "clinica-qa",
  dentistId: "dentista-qa",
  notesAccess: true,
};

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Notas internas",
  component: Notes,
});

export const NotaOperacional = meta.story({
  args: {
    path: "/patients/paciente-qa/notes",
    actor,
    writable: true,
    zone: "America/Sao_Paulo",
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/patients/paciente-qa/notes", () =>
        HttpResponse.json([
          {
            id: "nota-qa",
            authorId: actor.id,
            authorName: "Dentista QA",
            parentId: null,
            body: "Confirmar preferência de horário.",
            createdAt: "2026-03-10T12:00:00Z",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await within(await canvas.findByRole("list")).findByText(
        "Confirmar preferência de horário.",
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Salvar nota" }),
    ).toBeVisible();
  },
});
