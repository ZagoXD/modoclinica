import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { formatDay } from "../model/unit";
import { ClinicSettings } from "./clinic-settings";
import { UnitPage } from "./unit-page";
import { Units } from "./units";

const meta = preview.meta({
  title: "Módulos/Clínica",
  parameters: { nextjs: { appDirectory: true } },
});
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
const dentist = {
  dentistId: "dentista-qa",
  name: "Dentista QA",
  state: "active",
  room: "Sala 1",
  hours: [
    {
      unitId: unit.id,
      weekday: 1,
      opens: 480,
      closes: 720,
      step: 30,
      breakStart: null,
      breakEnd: null,
    },
  ],
};
const path = "/api/v1/units/" + unit.id;
const day = "2099-12-25";
const body = () => within(document.body);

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
    const submit = canvas.getByRole("button", {
      name: "Salvar dados da clínica",
    });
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
      <UnitPage id={unit.id} editable />
    </>
  ),
  beforeEach: ({ msw }) => {
    getRouter().push.mockClear();
    let savedUnit = unit;
    let weekly: { weekday: number; opens: number; closes: number }[] = [
      { weekday: 1, opens: 480, closes: 720 },
    ];
    let team = [dentist];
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
      http.post("/api/v1/units", async ({ request }) => {
        await expect(await request.json()).toEqual({
          code: "SUL",
          name: "Unidade Sul",
          address: "Rua Sul",
          city: "Campinas",
          uf: "SP",
          postalCode: null,
          phone: null,
          active: true,
        });
        return HttpResponse.json({ id: "unidade-sul" }, { status: 201 });
      }),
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
          weekly,
          exceptions: exception ? [exception] : [],
        }),
      ),
      http.put(path + "/hours", async ({ request }) => {
        const submitted = (await request.json()) as { days: typeof weekly };
        await expect(submitted).toEqual({
          days: [
            { weekday: 1, opens: 540, closes: 780 },
            { weekday: 2, opens: 480, closes: 1080 },
          ],
        });
        weekly = submitted.days;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(path + "/dentists", () => HttpResponse.json(team)),
      http.put(
        "/api/v1/dentists/" +
          dentist.dentistId +
          "/units/" +
          unit.id +
          "/hours",
        async ({ request }) => {
          await expect(await request.json()).toEqual({
            step: 30,
            days: [
              {
                weekday: 1,
                opens: 540,
                closes: 780,
                breakStart: null,
                breakEnd: null,
              },
            ],
          });
          team = [
            {
              ...dentist,
              hours: [{ ...dentist.hours[0], opens: 540, closes: 780 }],
            },
          ];
          return new HttpResponse(null, { status: 204 });
        },
      ),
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
    await userEvent.click(
      clinic.getByRole("button", { name: "Salvar dados da clínica" }),
    );
    await expect(await clinic.findByText("Operação concluída.")).toBeVisible();

    // Lista: cada unidade abre a própria página.
    const units = within(canvas.getByRole("region", { name: "Unidades" }));
    const card = await units.findByRole("link", { name: /Unidade QA/ });
    await expect(card).toHaveAttribute(
      "href",
      "/configuracoes/unidades/" + unit.id,
    );
    await expect(
      await within(card).findByText("1 dentista atende aqui"),
    ).toBeVisible();
    await expect(
      await within(card).findByRole("listitem", {
        name: "Segunda, 08:00 às 12:00",
      }),
    ).toBeVisible();
    await userEvent.click(
      units.getByRole("button", { name: "Adicionar unidade" }),
    );
    const creation = within(
      await canvas.findByRole("dialog", { name: "Adicionar unidade" }),
    );
    await expect(creation.getByLabelText("Nome da unidade")).toHaveValue("");
    await userEvent.type(creation.getByLabelText("Código da unidade"), "SUL");
    await userEvent.type(
      creation.getByLabelText("Nome da unidade"),
      "Unidade Sul",
    );
    await userEvent.type(creation.getByLabelText("Endereço"), "Rua Sul");
    await userEvent.type(creation.getByLabelText("Cidade"), "Campinas");
    await userEvent.type(creation.getByLabelText("UF"), "SP");
    await userEvent.click(
      creation.getByRole("button", { name: "Adicionar unidade" }),
    );
    await waitFor(() =>
      expect(getRouter().push).toHaveBeenCalledWith(
        "/configuracoes/unidades/unidade-sul",
      ),
    );
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: "Adicionar unidade" }),
      ).toBeNull(),
    );

    // Página da unidade: dados. Ao salvar, a página recarrega a lista sem
    // voltar ao esqueleto: a equipe e as exceções continuam montadas.
    const teamSection = await canvas.findByRole("region", {
      name: "Quem atende",
    });
    const exceptionsSection = canvas.getByRole("region", { name: "Exceções" });
    await userEvent.click(
      await canvas.findByRole("button", { name: "Editar dados" }),
    );
    const data = within(
      await canvas.findByRole("dialog", { name: "Editar dados da unidade" }),
    );
    const unitName = data.getByLabelText("Nome da unidade");
    await expect(unitName).toHaveValue(unit.name);
    await userEvent.clear(unitName);
    await userEvent.type(unitName, "Unidade revisada");
    await userEvent.click(data.getByRole("button", { name: "Salvar dados" }));
    await expect(
      await body().findByText("Dados da unidade salvos."),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: /^Unidade revisada/ }),
    ).toBeVisible();
    await expect(teamSection.isConnected && exceptionsSection.isConnected).toBe(
      true,
    );

    // Funcionamento: a semana inteira de uma vez.
    const hours = within(
      await canvas.findByRole("region", { name: "Funcionamento" }),
    );
    await expect(
      await hours.findByRole("listitem", { name: "Segunda, 08:00 às 12:00" }),
    ).toBeVisible();
    await expect(
      hours.getByRole("listitem", { name: "Terça, fechada" }),
    ).toBeVisible();
    await userEvent.click(
      hours.getByRole("button", { name: "Editar funcionamento" }),
    );
    const week = within(
      await canvas.findByRole("dialog", {
        name: "Funcionamento de Unidade revisada",
      }),
    );
    const opens = week.getByLabelText("Início na segunda");
    const closes = week.getByLabelText("Fim na segunda");
    await userEvent.clear(opens);
    await userEvent.type(opens, "09:00");
    await userEvent.clear(closes);
    await userEvent.type(closes, "13:00");
    await userEvent.click(week.getByRole("checkbox", { name: "Terça" }));
    await userEvent.click(
      week.getByRole("button", { name: "Salvar funcionamento" }),
    );
    await expect(
      await body().findByText("Funcionamento salvo."),
    ).toBeInTheDocument();
    await expect(
      await hours.findByRole("listitem", { name: "Segunda, 09:00 às 13:00" }),
    ).toBeVisible();
    await expect(
      hours.getByRole("listitem", { name: "Terça, 08:00 às 18:00" }),
    ).toBeVisible();

    // Quem atende: o expediente do dentista fica na unidade.
    const team = within(canvas.getByRole("region", { name: "Quem atende" }));
    await expect(await team.findByText("08:00–12:00")).toBeVisible();
    await userEvent.click(
      team.getByRole("button", { name: "Editar expediente de Dentista QA" }),
    );
    const schedule = within(
      await canvas.findByRole("dialog", { name: "Expediente de Dentista QA" }),
    );
    await expect(
      schedule.getByLabelText(/Intervalo entre horários/),
    ).toHaveValue(30);
    const start = schedule.getByLabelText("Início na segunda");
    const end = schedule.getByLabelText("Fim na segunda");
    await userEvent.clear(start);
    await userEvent.type(start, "09:00");
    await userEvent.clear(end);
    await userEvent.type(end, "13:00");
    await userEvent.click(
      schedule.getByRole("button", { name: "Salvar expediente" }),
    );
    await expect(
      await body().findByText("Expediente salvo."),
    ).toBeInTheDocument();
    await expect(await team.findByText("09:00–13:00")).toBeVisible();

    // Exceções: adicionar e remover um feriado.
    const exceptions = within(canvas.getByRole("region", { name: "Exceções" }));
    await expect(
      await exceptions.findByText("Nenhuma exceção pela frente."),
    ).toBeVisible();
    await userEvent.click(
      exceptions.getByRole("button", { name: "Adicionar exceção" }),
    );
    const holiday = within(
      await canvas.findByRole("dialog", { name: "Adicionar exceção" }),
    );
    await expect(
      holiday.getByRole("checkbox", { name: "Fechada o dia todo" }),
    ).toBeChecked();
    await userEvent.type(holiday.getByLabelText("Data"), day);
    await userEvent.click(
      holiday.getByRole("button", { name: "Adicionar exceção" }),
    );
    await expect(
      await body().findByText("Exceção adicionada."),
    ).toBeInTheDocument();
    await expect(await exceptions.findByText(formatDay(day))).toBeVisible();
    await expect(exceptions.getByText("Fechada")).toBeVisible();
    await userEvent.click(
      exceptions.getByRole("button", {
        name: "Remover exceção de " + formatDay(day),
      }),
    );
    await expect(
      await body().findByText("Exceção removida."),
    ).toBeInTheDocument();
    await expect(
      await exceptions.findByText("Nenhuma exceção pela frente."),
    ).toBeVisible();
  },
});

export const Leitura = meta.story({
  name: "UI-06 unidade e dados da clínica em leitura",
  render: () => (
    <>
      <ClinicSettings editable={false} />
      <Units editable={false} />
      <UnitPage id={unit.id} editable={false} />
    </>
  ),
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/settings", () =>
        HttpResponse.json({
          ...settings,
          bufferAfter: 10,
          cancellationPolicy: "Avise com um dia de antecedência.",
        }),
      ),
      http.get("/api/v1/units", () => HttpResponse.json([unit])),
      http.get(path + "/hours", () =>
        HttpResponse.json({
          weekly: [],
          exceptions: [{ day, opens: 480, closes: 720 }],
        }),
      ),
      http.get(path + "/dentists", () => HttpResponse.json([dentist])),
    );
  },
  play: async ({ canvas }) => {
    const clinic = within(
      canvas.getByRole("region", { name: "Dados da clínica" }),
    );
    await expect(
      await clinic.findByText("Somente a administração altera estes dados."),
    ).toBeVisible();
    await expect(await clinic.findByText(settings.name)).toBeVisible();
    await expect(clinic.getByText("Rua QA · São Paulo/SP")).toBeVisible();
    await expect(clinic.getByText("Sem margem")).toBeVisible();
    await expect(clinic.getByText("10 min")).toBeVisible();
    await expect(
      clinic.getByText("Avise com um dia de antecedência."),
    ).toBeVisible();
    await expect(clinic.queryByRole("textbox")).toBeNull();
    await expect(
      clinic.queryByRole("button", { name: "Salvar dados da clínica" }),
    ).toBeNull();
    const units = within(canvas.getByRole("region", { name: "Unidades" }));
    await expect(
      await units.findByRole("link", { name: /Unidade QA/ }),
    ).toBeVisible();
    await expect(
      units.queryByRole("button", { name: "Adicionar unidade" }),
    ).toBeNull();
    const hours = within(
      await canvas.findByRole("region", { name: "Funcionamento" }),
    );
    await expect(
      await hours.findByRole("listitem", { name: "Segunda, fechada" }),
    ).toBeVisible();
    const team = within(canvas.getByRole("region", { name: "Quem atende" }));
    await expect(await team.findByText("Unidade fechada")).toBeVisible();
    await expect(await canvas.findByText(formatDay(day))).toBeVisible();
    for (const action of [
      "Editar dados",
      "Editar funcionamento",
      "Vincular dentista",
      "Editar expediente de Dentista QA",
      "Adicionar exceção",
      "Remover exceção de " + formatDay(day),
    ])
      await expect(canvas.queryByRole("button", { name: action })).toBeNull();
  },
});

export const DadosIncompletosEmLeitura = meta.story({
  name: "UI-06 dados da clínica sem contato aparecem como não informados",
  render: () => <ClinicSettings editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/settings", () =>
        HttpResponse.json({
          ...settings,
          address: null,
          city: null,
          uf: null,
          bufferBefore: 5,
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(settings.name)).toBeVisible();
    await expect(canvas.getByText("5 min")).toBeVisible();
    const address = canvas.getByText("Endereço").nextElementSibling;
    await expect(address).toHaveTextContent("Não informado");
    await expect(address).toHaveClass("muted");
  },
});

export const ListaDeUnidades = meta.story({
  name: "EQ-03 lista de unidades com funcionamento e equipe",
  render: () => <Units editable={false} />,
  beforeEach: ({ msw }) => {
    const units = [
      unit,
      { ...unit, id: "unidade-sul", name: "Unidade Sul", active: false },
      { ...unit, id: "unidade-norte", name: "Unidade Norte" },
    ];
    msw.use(
      http.get("/api/v1/units", () => HttpResponse.json(units)),
      http.get(path + "/hours", () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
      http.get(path + "/dentists", () => HttpResponse.json([])),
      http.get("/api/v1/units/unidade-sul/hours", async () => {
        await delay("infinite");
        return HttpResponse.json({ weekly: [], exceptions: [] });
      }),
      http.get("/api/v1/units/unidade-sul/dentists", () =>
        HttpResponse.json([dentist, { ...dentist, dentistId: "outro" }]),
      ),
      http.get("/api/v1/units/unidade-norte/hours", () =>
        HttpResponse.json({
          weekly: [{ weekday: 6, opens: 480, closes: 720 }],
          exceptions: [],
        }),
      ),
      http.get("/api/v1/units/unidade-norte/dentists", async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    const card = (name: string) =>
      within(canvas.getByRole("link", { name: new RegExp(name) }));
    await expect(
      await canvas.findByRole("link", { name: /Unidade QA/ }),
    ).toBeVisible();
    await expect(
      await card("Unidade QA").findByText("Nenhum dentista atende aqui"),
    ).toBeVisible();
    await expect(
      await card("Unidade Sul").findByText("2 dentistas atendem aqui"),
    ).toBeVisible();
    await expect(card("Unidade Sul").getByText("Inativo")).toBeVisible();
    await expect(
      card("Unidade Sul").queryByRole("list", {
        name: "Funcionamento semanal",
      }),
    ).toBeNull();
    await expect(
      await card("Unidade Norte").findByRole("listitem", {
        name: "Sábado, 08:00 às 12:00",
      }),
    ).toBeVisible();
    await expect(card("Unidade Norte").getByText("…")).toBeVisible();
  },
});

export const UnidadesCarregando = meta.story({
  name: "EQ-03 lista de unidades em espera",
  render: () => <Units editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando unidades…" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("list")).toBeNull();
  },
});

export const UnidadesVazias = meta.story({
  name: "EQ-03 lista de unidades vazia",
  render: () => <Units editable />,
  beforeEach: ({ msw }) => {
    msw.use(http.get("/api/v1/units", () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhuma unidade cadastrada."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("status", { name: "Carregando unidades…" }),
    ).toBeNull();
    const add = canvas.getByRole("button", { name: "Adicionar unidade" });
    await userEvent.click(add);
    const dialog = within(
      await canvas.findByRole("dialog", { name: "Adicionar unidade" }),
    );
    await expect(dialog.getByLabelText("Nome da unidade")).toHaveValue("");
    await expect(dialog.getByLabelText("Unidade ativa")).toBeChecked();
    // Fechar sem preencher descarta o modal sem pedir confirmação.
    await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(add).toHaveFocus());
  },
});
