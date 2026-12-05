import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { ApiSchema } from "@/shared/api";
import { Contacts } from "./contacts";

const path = "/patients/paciente-qa/responsibles";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Responsáveis",
  component: Contacts,
});

export const ResponsavelLegal = meta.story({
  args: { path, editable: true },
  beforeEach: ({ msw }) => {
    let contacts: ApiSchema<"Responsible">[] = [
      {
        id: "responsavel-qa",
        name: "Responsável QA",
        relation: "Mãe",
        phone: "11922223333",
        email: null,
        legal: true,
        primaryContact: true,
        active: true,
      },
    ];
    msw.use(
      http.get("/api/v1" + path, () => HttpResponse.json(contacts)),
      http.post("/api/v1" + path, async ({ request }) => {
        const details = (await request.json()) as Omit<
          ApiSchema<"Responsible">,
          "id"
        >;
        const item = { ...details, id: "contato-" + contacts.length };
        contacts.push(item);
        return HttpResponse.json({ id: item.id }, { status: 201 });
      }),
      http.put("/api/v1" + path + "/:id", async ({ request, params }) => {
        const details = (await request.json()) as Omit<
          ApiSchema<"Responsible">,
          "id"
        >;
        contacts = contacts.map((row) =>
          row.id === params.id ? { ...details, id: row.id } : row,
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Responsável QA" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Adicionar responsável" }),
    ).toBeVisible();
  },
});

export const EditarResponsavel = ResponsavelLegal.extend({
  name: "Atualizar responsável legal e refletir o novo nome na ficha",
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Responsável QA" }),
    );
    const name = canvas.getByLabelText("Nome do responsável");
    await userEvent.clear(name);
    await userEvent.type(name, "Responsável atualizado");
    await expect(
      canvas.getByRole("checkbox", { name: "Responsável legal" }),
    ).toBeChecked();
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar responsável" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Responsável atualizado" }),
    ).toBeVisible();
  },
});

export const SemResponsavelEmLeitura = meta.story({
  args: { path, editable: false },
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1" + path, () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Nenhum registro.")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Adicionar responsável" }),
    ).toBeNull();
  },
});
