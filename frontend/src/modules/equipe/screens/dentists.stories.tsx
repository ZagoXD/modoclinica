import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Dentists } from "./dentists";

const meta = preview.meta({ title: "Módulos/Equipe", component: Dentists });
const dentist = {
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
const draft = {
  ...dentist,
  id: "rascunho-qa",
  name: "Dentista em rascunho",
  state: "draft",
  email: null,
};
const unit = { id: "unidade-qa", name: "Unidade QA", active: true };
const path = "/api/v1/dentists/" + dentist.id;
type Canvas = ReturnType<typeof within>;

/** Abre o campo de escolha com busca e devolve a lista de opções aberta. */
async function openList(scope: Canvas, label: string) {
  const input = scope.getByLabelText(label);
  await userEvent.click(input);
  return within(
    await waitFor(() => {
      const list = document.getElementById(
        input.getAttribute("aria-controls") ?? "",
      );
      if (!list) throw new Error("Lista de " + label + " fechada.");
      return list;
    }),
  );
}

export const Administracao = meta.story({
  name: "EQ-16 a EQ-19 edição, atribuição de unidade, horário e convite",
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let current = dentist;
    let room: string | null = null;
    const hours = [
      {
        unitId: unit.id,
        weekday: 1,
        opens: 540,
        closes: 780,
        step: 30,
        breakStart: null,
        breakEnd: null,
      },
    ];
    msw.use(
      http.get("/api/v1/dentists", () => HttpResponse.json([current, draft])),
      http.get("/api/v1/units", () =>
        HttpResponse.json([
          unit,
          { ...unit, id: "off", active: false, name: "Unidade inativa" },
        ]),
      ),
      http.get("/api/v1/specialties", () =>
        HttpResponse.json([
          { id: "espec-qa", name: "Clínica geral", active: true },
        ]),
      ),
      http.get(path, () =>
        HttpResponse.json({
          dentist: current,
          units: room ? [{ unitId: unit.id, room }] : [],
          hours: room ? hours : [],
          specialties: ["espec-qa"],
        }),
      ),
      http.get("/api/v1/dentists/" + draft.id, () =>
        HttpResponse.json({
          dentist: draft,
          units: [],
          hours: [],
          specialties: [],
        }),
      ),
      http.put(path + "/units/" + unit.id, async ({ request }) => {
        await expect(await request.json()).toEqual({ room: "Sala 2" });
        room = "Sala 2";
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(path, async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          name: "Dentista atualizado",
          state: "active",
          specialties: ["espec-qa"],
        });
        current = { ...dentist, name: "Dentista atualizado" };
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(path + "/invite", () =>
        HttpResponse.json({ id: "convite-qa" }, { status: 201 }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: dentist.name }),
    );
    await expect(
      await canvas.findByText(
        "Vincule uma unidade para definir onde e quando o dentista atende.",
      ),
    ).toBeVisible();
    const assignment = await openList(canvas, "Unidade do dentista");
    await expect(
      await assignment.findByRole("option", { name: unit.name }),
    ).toBeInTheDocument();
    await expect(
      assignment.queryByRole("option", { name: "Unidade inativa" }),
    ).toBeNull();
    await userEvent.click(assignment.getByRole("option", { name: unit.name }));
    await userEvent.type(canvas.getByLabelText("Sala"), "Sala 2");
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular unidade" }),
    );
    // O expediente aparece por unidade; a edição fica na página da unidade.
    const summary = within(
      await canvas.findByRole("region", { name: "Expediente em Unidade QA" }),
    );
    await expect(
      summary.getByRole("heading", { name: /Unidade QA\s*Sala 2/ }),
    ).toBeVisible();
    await expect(summary.getByText("09:00 – 13:00")).toBeVisible();
    await expect(
      summary.getByRole("link", { name: "Editar na unidade" }),
    ).toHaveAttribute("href", "/configuracoes/unidades/" + unit.id);
    await userEvent.click(
      canvas.getByRole("button", { name: "Enviar convite de dentista" }),
    );
    await expect(await canvas.findByText("Operação concluída.")).toBeVisible();
    const profileName = canvas.getByLabelText("Nome do dentista");
    await userEvent.clear(profileName);
    await userEvent.type(profileName, "Dentista atualizado");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar dentista" }),
    );
    await expect(
      await canvas.findByRole("heading", {
        name: "Unidades e expediente de Dentista atualizado",
      }),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: draft.name }),
    );
    await expect(
      await canvas.findByText(
        "Vincule uma unidade para definir onde e quando o dentista atende.",
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Enviar convite de dentista" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar dentista" }),
    );
    const creation = within(
      await canvas.findByRole("dialog", { name: "Adicionar dentista" }),
    );
    await expect(creation.getByLabelText("Nome do dentista")).toHaveValue("");
    await expect(creation.getByLabelText("Situação do dentista")).toHaveValue(
      "Rascunho",
    );
  },
});

export const Leitura = meta.story({
  name: "UI-06 equipe em modo somente leitura",
  args: { editable: false },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/dentists", () => HttpResponse.json([dentist])),
      http.get("/api/v1/units", () => HttpResponse.json([unit])),
      http.get("/api/v1/specialties", () => HttpResponse.json([])),
      http.get(path, () =>
        HttpResponse.json({
          dentist,
          units: [{ unitId: unit.id, room: null }],
          hours: [],
          specialties: [],
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: dentist.name }),
    );
    await expect(
      await canvas.findByText("Sem expediente nesta unidade."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Ver na unidade" }),
    ).toHaveAttribute("href", "/configuracoes/unidades/" + unit.id);
    await expect(
      canvas.queryByRole("button", { name: "Vincular unidade" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Salvar dentista" }),
    ).toBeNull();
  },
});
