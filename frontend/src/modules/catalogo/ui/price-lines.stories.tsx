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
    let line = {
      procedureId: procedure.id,
      amount: 65,
      duration: 25 as number | null,
      active: true,
    };
    msw.use(
      http.get("/api/v1/price-tables/tabela-qa/lines", () =>
        HttpResponse.json([line]),
      ),
      http.put(
        "/api/v1/price-tables/tabela-qa/lines/procedimento-qa",
        async ({ request }) => {
          const input = (await request.json()) as Pick<
            typeof line,
            "amount" | "duration" | "active"
          >;
          line = { ...line, ...input };
          return new HttpResponse(null, { status: 204 });
        },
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

export const ZeroEmLeitura = meta.story({
  args: { table, procedures: [procedure], editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/price-tables/tabela-qa/lines", () =>
        HttpResponse.json([
          {
            procedureId: procedure.id,
            amount: 0,
            duration: null,
            active: false,
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Avaliação ·.*0,00 · Inativa/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Salvar tarifa" }),
    ).toBeNull();
  },
});
