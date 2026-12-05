import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ClinicSettings } from "./clinic-settings";
import { Units } from "./units";

const meta = preview.meta({ title: "Módulos/Clínica" });
const address = {
  address: "Rua QA",
  city: "São Paulo",
  uf: "SP",
  postalCode: null,
  phone: null,
};
const unit = {
  ...address,
  id: "unidade-qa",
  name: "Unidade QA",
  code: "QA",
  active: true,
};
const settings = {
  ...address,
  id: "clinica-qa",
  name: "Clínica QA",
  timeZone: "America/Sao_Paulo",
  slotMinutes: 30,
  bufferBefore: 0,
  bufferAfter: 0,
  description: null,
  bookingInstructions: null,
  cancellationPolicy: null,
};
const path = "/api/v1/units/" + unit.id;
const day = "2026-12-25";

export const CorrigirFusoSimulado = meta.story({
  name: "EQ-02 fuso inválido simulado preserva o formulário e permite salvar",
  render: () => <ClinicSettings editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
      http.put("/api/v1/clinic/settings", async ({ request }) => {
        const input = (await request.json()) as Pick<
          typeof settings,
          "timeZone" | "slotMinutes"
        >;
        if (input.timeZone !== settings.timeZone)
          return HttpResponse.json(
            { title: "Fuso horário inválido." },
            { status: 400 },
          );
        await expect(input.slotMinutes).toBe(30);
        return HttpResponse.json({ ...settings, ...input });
      }),
    );
  },
  play: async ({ canvas }) => {
    const zone = await canvas.findByLabelText("Fuso horário");
    const submit = canvas.getByRole("button", { name: /^Salvar$/ });
    await userEvent.clear(zone);
    await userEvent.type(zone, "Fuso/inválido");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Fuso horário inválido.",
    );
    await expect(zone).toHaveValue("Fuso/inválido");
    await userEvent.clear(zone);
    await userEvent.type(zone, settings.timeZone);
    await userEvent.click(submit);
    await expect(await canvas.findByText("Operação concluída.")).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const Gestao = meta.story({
  name: "EQ-02 a EQ-09 clínica, unidade, horário e exceção",
  render: () => (
    <>
      <ClinicSettings editable />
      <Units editable />
    </>
  ),
  beforeEach: ({ msw }) => {
    let savedUnit = unit;
    let hours = { weekday: 1, opens: 480, closes: 720 };
    let exception: { day: string; opens: null; closes: null } | undefined;
    msw.use(
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
      http.put("/api/v1/clinic/settings", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          name: "Clínica revisada",
          slotMinutes: 30,
          timeZone: settings.timeZone,
        });
        return HttpResponse.json({ ...settings, name: "Clínica revisada" });
      }),
      http.get("/api/v1/units", () => HttpResponse.json([savedUnit])),
      http.put(path, async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          code: "QA",
          address: unit.address,
          active: true,
          name: "Unidade revisada",
        });
        savedUnit = { ...unit, name: "Unidade revisada" };
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(path + "/hours", () =>
        HttpResponse.json({
          weekly: [hours],
          exceptions: exception ? [exception] : [],
        }),
      ),
      http.put(path + "/hours/1", async ({ request }) => {
        const submitted = (await request.json()) as {
          opens: number;
          closes: number;
        };
        await expect(submitted).toEqual({ opens: 540, closes: 780 });
        hours = { weekday: 1, ...submitted };
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(path + "/exceptions/" + day, async ({ request }) => {
        await expect(await request.json()).toEqual({
          opens: null,
          closes: null,
        });
        exception = { day, opens: null, closes: null };
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(path + "/exceptions/" + day, () => {
        exception = undefined;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    const clinic = within(
      canvas.getByRole("region", { name: "Dados da clínica" }),
    );
    const name = await clinic.findByLabelText("Nome da clínica");
    await userEvent.clear(name);
    await userEvent.type(name, "Clínica revisada");
    await userEvent.click(clinic.getByRole("button", { name: "Salvar" }));
    await expect(await clinic.findByText("Operação concluída.")).toBeVisible();
    const units = within(canvas.getByRole("region", { name: "Unidades" }));
    await userEvent.click(
      await units.findByRole("button", { name: unit.name }),
    );
    const unitName = await units.findByLabelText("Nome da unidade");
    await userEvent.clear(unitName);
    await userEvent.type(unitName, "Unidade revisada");
    await userEvent.click(
      await units.findByRole("button", { name: /^Salvar$/ }),
    );
    await expect(
      await units.findByRole("heading", {
        name: "Expediente de Unidade revisada",
      }),
    ).toBeVisible();
    const week = within(
      await units.findByRole("form", { name: "Expediente semanal" }),
    );
    await userEvent.selectOptions(
      week.getByRole("combobox", { name: "Dia da semana" }),
      "1",
    );
    await userEvent.type(week.getByLabelText("Abre"), "09:00");
    await userEvent.type(week.getByLabelText("Fecha"), "13:00");
    await userEvent.click(
      week.getByRole("button", { name: "Salvar expediente" }),
    );
    await expect(await units.findByText(/09:00 – 13:00/)).toBeVisible();
    const exception = within(
      units.getByRole("form", { name: "Exceção de expediente" }),
    );
    await userEvent.type(exception.getByLabelText("Data da exceção"), day);
    await userEvent.click(
      exception.getByRole("button", { name: "Salvar exceção" }),
    );
    await expect(await units.findByText(/2026-12-25 · Fechado/)).toBeVisible();
    await userEvent.selectOptions(
      await units.findByLabelText(/^Exceção$/),
      day,
    );
    await userEvent.click(
      units.getByRole("button", { name: "Remover exceção" }),
    );
    await expect(
      await units.findByText("Sem exceções de expediente."),
    ).toBeVisible();
    await userEvent.click(
      units.getByRole("button", { name: "Adicionar unidade" }),
    );
    await expect(units.getByLabelText("Nome da unidade")).toHaveValue("");
  },
});

export const Leitura = meta.story({
  name: "UI-06 unidade e dados da clínica em leitura",
  render: () => (
    <>
      <ClinicSettings editable={false} />
      <Units editable={false} />
    </>
  ),
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
      http.get("/api/v1/units", () => HttpResponse.json([unit])),
      http.get(path + "/hours", () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Nome da clínica"),
    ).toBeDisabled();
    await userEvent.click(
      await canvas.findByRole("button", { name: unit.name }),
    );
    await expect(
      await canvas.findByText("Sem expediente semanal."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Salvar expediente" }),
    ).toBeNull();
  },
});
