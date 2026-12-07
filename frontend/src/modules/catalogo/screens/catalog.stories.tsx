import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Catalog } from "./catalog";

const meta = preview.meta({ title: "Módulos/Catálogo", component: Catalog });
const root = "/api/v1";
const base = { name: "Registro QA", active: true, code: "QA" };
const items = [
  {
    path: "specialties",
    title: "Especialidades",
    singular: "especialidade",
    row: { ...base, id: "especialidade-qa", name: "Clínica geral" },
  },
  {
    path: "insurers",
    title: "Operadoras",
    singular: "operadora",
    row: { ...base, id: "operadora-qa", name: "Operadora QA" },
  },
  {
    path: "insurance-plans",
    title: "Convênios",
    singular: "plano de convênio",
    row: {
      ...base,
      id: "plano-qa",
      insurerId: "operadora-qa",
      name: "Plano QA",
    },
  },
  {
    path: "procedures",
    title: "Procedimentos",
    singular: "procedimento",
    row: {
      ...base,
      id: "procedimento-qa",
      name: "Avaliação QA",
      specialtyId: "especialidade-qa",
      duration: 30,
      basePrice: 80,
      bufferBefore: 5,
      bufferAfter: 10,
      instructions: null,
      dentistIds: ["dentista-qa"],
    },
  },
  {
    path: "price-tables",
    title: "Tabelas de preços",
    singular: "tabela de preços",
    row: {
      ...base,
      id: "tabela-qa",
      name: "Tabela QA",
      scope: "insurance",
      unitId: null,
      dentistId: null,
      planId: "plano-qa",
    },
  },
] as const;
const pricePath = root + "/price-tables/tabela-qa/lines";

export const Edicao = meta.story({
  name: "UI-06 edita catálogo, vínculos e tarifa de convênio",
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let lines = [
      {
        procedureId: "procedimento-qa",
        amount: 35,
        duration: 50,
        active: true,
      },
      { procedureId: "inexistente", amount: 70, duration: null, active: false },
    ];
    const catalog = items.flatMap(({ path, row }) => {
      let currentName: string = row.name;
      return [
        http.get(root + "/" + path, () =>
          HttpResponse.json([{ ...row, name: currentName }]),
        ),
        http.put(root + "/" + path + "/" + row.id, async ({ request }) => {
          const update = await request.json();
          currentName = row.name + " revisado";
          await expect(update).toMatchObject({
            name: currentName,
            active: true,
          });
          if (path === "price-tables")
            await expect(update).toMatchObject({
              scope: "insurance",
              planId: "plano-qa",
              unitId: null,
            });
          return new HttpResponse(null, { status: 204 });
        }),
      ];
    });
    msw.use(
      ...catalog,
      http.get(root + "/dentists", () =>
        HttpResponse.json([{ id: "dentista-qa", name: "Dentista QA" }]),
      ),
      http.get(root + "/units", () =>
        HttpResponse.json([{ id: "unidade-qa", name: "Unidade QA" }]),
      ),
      http.get(pricePath, () => HttpResponse.json(lines)),
      http.put(pricePath + "/procedimento-qa", async ({ request }) => {
        const price = (await request.json()) as {
          amount: number;
          duration: number | null;
          active: boolean;
        };
        await expect(price).toEqual({
          amount: 0,
          duration: null,
          active: true,
        });
        lines = [{ ...price, procedureId: "procedimento-qa" }, lines[1]];
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    for (const { title, singular, row } of items) {
      const region = within(canvas.getByRole("region", { name: title }));
      // O cadastro abre em um modal limpo; fechar sem alterações não pergunta.
      await userEvent.click(
        await region.findByRole("button", { name: "Adicionar " + singular }),
      );
      const creation = within(
        await region.findByRole("dialog", { name: "Adicionar " + singular }),
      );
      await expect(creation.getByLabelText(/^Nome$/)).toHaveValue("");
      await userEvent.click(creation.getByRole("button", { name: "Fechar" }));
      await waitFor(() =>
        expect(
          region.queryByRole("dialog", { name: "Adicionar " + singular }),
        ).toBeNull(),
      );
      await userEvent.click(
        await region.findByRole("button", { name: row.name }),
      );
      await expect(region.getByLabelText(/^Nome$/)).toHaveValue(row.name);
      if (title === "Convênios") {
        // A operadora renomeada acima já aparece na escolha do convênio.
        await waitFor(() =>
          expect(region.getByLabelText("Operadora")).toHaveValue(
            "Operadora QA revisado",
          ),
        );
      }
      await userEvent.clear(region.getByLabelText(/^Nome$/));
      await userEvent.type(
        region.getByLabelText(/^Nome$/),
        row.name + " revisado",
      );
      await userEvent.click(region.getByRole("button", { name: /^Salvar$/ }));
      await expect(
        await region.findByRole("button", { name: row.name + " revisado" }),
      ).toBeVisible();
    }
    await userEvent.click(
      await canvas.findByRole("button", { name: "Tabela QA revisado" }),
    );
    const lines = within(
      await canvas.findByRole("region", {
        name: "Tarifas de Tabela QA revisado",
      }),
    );
    await expect(
      await lines.findByText(/Procedimento · .*70,00/),
    ).toBeVisible();
    await expect(lines.getByText(/50 min/)).toBeVisible();
    await userEvent.click(lines.getByLabelText("Procedimento da tarifa"));
    await userEvent.click(
      await lines.findByRole("option", { name: "Avaliação QA revisado" }),
    );
    await userEvent.type(lines.getByLabelText("Valor em reais"), "0");
    await userEvent.click(lines.getByRole("button", { name: "Salvar tarifa" }));
    await expect(
      await lines.findByText(/Avaliação QA revisado · .*0,00/),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar opções do catálogo" }),
    );
  },
});

export const Leitura = meta.story({
  name: "PC-12 catálogo em leitura com tarifas e recuperação de erro",
  args: { editable: false },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    let first = true;
    msw.use(
      ...items.map(({ path, row }) =>
        http.get(root + "/" + path, () =>
          HttpResponse.json(path === "price-tables" ? [row] : []),
        ),
      ),
      http.get(root + "/dentists", () => HttpResponse.json([])),
      http.get(root + "/units", () => HttpResponse.json([])),
      http.get(pricePath, () => {
        if (first) {
          first = false;
          return HttpResponse.json(
            { title: "Tarifas indisponíveis" },
            { status: 503 },
          );
        }
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Tabela QA" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Tarifas indisponíveis",
    );
    await expect(
      canvas.queryByRole("button", { name: "Salvar tarifa" }),
    ).toBeNull();
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "Tarifas de Tabela QA" }),
      ).toBeVisible(),
    );
  },
});
