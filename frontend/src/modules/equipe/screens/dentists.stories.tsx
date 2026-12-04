import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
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

export const Administracao = meta.story({
  name: "EQ-16 a EQ-19 edição, atribuição de unidade, horário e convite",
  args: { editable: true },
  beforeEach: ({ msw }) => {
    let current = dentist;
    let room: string | null = null;
    let hours = [
      {
        unitId: "unidade-antiga",
        weekday: 1,
        opens: 480,
        closes: 720,
        step: 30,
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
          units: [{ unitId: unit.id, room }],
          hours,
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
      http.put(path + "/units/" + unit.id + "/hours/1", async ({ request }) => {
        await expect(await request.json()).toEqual({
          opens: 540,
          closes: 780,
          step: 30,
        });
        hours = [
          { unitId: unit.id, weekday: 1, opens: 540, closes: 780, step: 30 },
        ];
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
    const assignment = await canvas.findByLabelText("Unidade do dentista");
    await within(assignment).findByRole("option", { name: unit.name });
    await expect(assignment).not.toHaveTextContent("Unidade inativa");
    await userEvent.selectOptions(assignment, unit.id);
    await userEvent.type(canvas.getByLabelText("Sala"), "Sala 2");
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular unidade" }),
    );
    await expect(await canvas.findByText("Unidade QA Sala 2")).toBeVisible();
    const schedule = within(
      await canvas.findByRole("form", { name: "Horário do dentista" }),
    );
    await userEvent.selectOptions(
      schedule.getByLabelText("Unidade do horário"),
      unit.id,
    );
    await userEvent.selectOptions(
      schedule.getByLabelText("Dia do horário"),
      "1",
    );
    await userEvent.type(schedule.getByLabelText("Abre"), "09:00");
    await userEvent.type(schedule.getByLabelText("Fecha"), "13:00");
    await userEvent.click(
      schedule.getByRole("button", { name: "Salvar horário do dentista" }),
    );
    await expect(await canvas.findByText(/09:00 – 13:00/)).toBeVisible();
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
        name: "Vínculos e horários de Dentista atualizado",
      }),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: draft.name }),
    );
    await expect(
      await canvas.findByText("Sem unidades vinculadas."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Enviar convite de dentista" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar dentista" }),
    );
    await expect(canvas.getByLabelText("Situação do dentista")).toHaveValue(
      "draft",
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
        HttpResponse.json({ dentist, units: [], hours: [], specialties: [] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: dentist.name }),
    );
    await expect(await canvas.findByText("Sem expediente.")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Vincular unidade" }),
    ).toBeNull();
  },
});
