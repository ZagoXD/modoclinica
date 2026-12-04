import { http, HttpResponse } from "msw";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DentistDetails } from "./dentist-details";
import type { ApiSchema } from "@/shared/api";

const row: ApiSchema<"Dentist"> = {
  id: "dentista-qa",
  name: "Dentista QA",
  state: "active",
  email: "dentista@example.test",
  cro: "123",
  croUf: "SP",
  phone: null,
  bufferBefore: 0,
  bufferAfter: 0,
};

const meta = preview.meta({
  title: "Componentes de domínio/Equipe/Ficha do dentista",
  component: DentistDetails,
});

export const ComUnidade = meta.story({
  args: { row, editable: true, reload: fn() },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/dentists/dentista-qa", () =>
        HttpResponse.json({
          dentist: row,
          units: [{ unitId: "unidade-qa", room: "Sala 2" }],
          hours: [],
          specialties: [],
        }),
      ),
      http.get("/api/v1/units", () =>
        HttpResponse.json([
          { id: "unidade-qa", name: "Unidade Centro", active: true },
        ]),
      ),
      http.get("/api/v1/specialties", () => HttpResponse.json([])),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Unidade Centro.*Sala 2/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Salvar dentista" }),
    ).toBeVisible();
  },
});
