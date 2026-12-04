import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Lines } from "./price-lines";
import type { ApiSchema } from "@/shared/api";

const table: ApiSchema<"PriceTable"> = {
  id: "tabela-qa",
  name: "Convênio QA",
  scope: "insurance",
  unitId: null,
  dentistId: null,
  planId: "plano-qa",
  active: true,
};
const procedure: ApiSchema<"Procedure"> = {
  id: "procedimento-qa",
  code: "AV",
  name: "Avaliação",
  specialtyId: null,
  duration: 30,
  basePrice: 85,
  bufferBefore: 0,
  bufferAfter: 0,
  instructions: null,
  dentistIds: [],
  active: true,
};

const meta = preview.meta({
  title: "Componentes de domínio/Catálogo/Tarifas",
  component: Lines,
});

export const Convenio = meta.story({
  args: { table, procedures: [procedure], editable: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/price-tables/tabela-qa/lines", () =>
        HttpResponse.json([
          { procedureId: procedure.id, amount: 65, duration: 25, active: true },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Avaliação ·.*65,00/)).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Salvar tarifa" }),
    ).toBeVisible();
  },
});
