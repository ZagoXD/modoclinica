import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Contacts } from "./contacts";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Responsáveis",
  component: Contacts,
});

export const ResponsavelLegal = meta.story({
  args: { path: "/patients/paciente-qa/responsibles", editable: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/patients/paciente-qa/responsibles", () =>
        HttpResponse.json([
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
        ]),
      ),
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
