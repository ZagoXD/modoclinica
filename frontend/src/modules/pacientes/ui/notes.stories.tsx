import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Notes } from "./notes";
import type { Actor, ApiSchema } from "@/shared/api";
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
  args: {
    path: "/patients/paciente-qa/notes",
    actor,
    writable: true,
    zone: "America/Sao_Paulo",
  },
  beforeEach: ({ msw }) => {
    const notes: ApiSchema<"PatientNote">[] = [
      {
        id: "nota-qa",
        authorId: actor.id,
        authorName: "Dentista QA",
        parentId: null,
        body: "Confirmar preferência de horário.",
        createdAt: "2026-03-10T12:00:00Z",
      },
    ];
    msw.use(
      http.get("/api/v1/patients/paciente-qa/notes", () =>
        HttpResponse.json(notes),
      ),
      http.post("/api/v1/patients/paciente-qa/notes", async ({ request }) => {
        const input = (await request.json()) as {
          body: string;
          parentId: string | null;
        };
        const note = { ...notes[0], ...input, id: "nova-nota-" + notes.length };
        notes.push(note);
        return HttpResponse.json({ id: note.id }, { status: 201 });
      }),
    );
  },
});

export const NotaOperacional = meta.story({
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

export const AdendoComAutoria = meta.story({
  play: async ({ canvas }) => {
    const parent = canvas.getByLabelText("Adendo de uma nota");
    await within(parent).findByRole("option", {
      name: /Confirmar preferência/,
    });
    await userEvent.selectOptions(parent, "nota-qa");
    await userEvent.type(
      canvas.getByLabelText("Nota operacional"),
      "Preferência registrada.",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Salvar nota" }));
    await expect(
      await canvas.findByText("Preferência registrada."),
    ).toBeVisible();
    await expect(canvas.getByText(/^Adendo · Dentista QA/)).toBeVisible();
  },
});
