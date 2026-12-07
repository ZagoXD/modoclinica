import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Unit } from "@/shared/api";
import type { DayLimit } from "@/shared/forms";
import { UnitTeam } from "./unit-team";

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

const unit: Unit = {
  id: "unidade-qa",
  code: "QA",
  name: "Unidade Centro",
  address: "Rua QA",
  city: "São Paulo",
  uf: "SP",
  postalCode: null,
  phone: null,
  active: true,
};
const team = "/api/v1/units/" + unit.id + "/dentists";
const open = { opens: 480, closes: 1080 };
const limits: Record<number, DayLimit> = {
  1: open,
  2: open,
  3: open,
  4: open,
  5: open,
  6: { opens: 480, closes: 720 },
  7: null,
};
const day = (weekday: number, opens: number, closes: number, step = 20) => ({
  unitId: unit.id,
  weekday,
  opens,
  closes,
  step,
  breakStart: null as number | null,
  breakEnd: null as number | null,
});
const dentist = {
  dentistId: "dentista-qa",
  name: "Dentista QA",
  state: "active",
  room: "Sala 1",
  hours: [day(1, 480, 720)],
};
const newcomer = {
  dentistId: "dentista-nova",
  name: "Dentista Nova",
  state: "active",
  room: null,
  hours: [],
};
const body = () => within(document.body);
let sent: unknown[] = [];

const meta = preview.meta({
  title: "Componentes de domínio/Clínica/Quem atende",
  component: UnitTeam,
  args: { unit, limits, defaultStep: 30, editable: true },
});

export const AvisosForaDoFuncionamento = meta.story({
  name: "EQ-18 semana dos dentistas com pausa e avisos fora do funcionamento",
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(team, () =>
        HttpResponse.json([
          {
            ...dentist,
            hours: [
              { ...day(1, 480, 720), breakStart: 600, breakEnd: 615 },
              day(2, 420, 720),
              day(3, 480, 1140),
              day(6, 480, 720),
              day(7, 480, 720),
            ],
          },
          { ...newcomer, state: "inactive", room: "Sala 2" },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    const table = within(
      await canvas.findByRole("table", {
        name: "Expediente dos dentistas em Unidade Centro",
      }),
    );
    const row = within(table.getByRole("row", { name: /^Dentista QA Sala 1/ }));
    // Segunda (com pausa), sábado (no limite) e domingo (unidade fechada).
    await expect(row.getAllByText("08:00–12:00")).toHaveLength(3);
    await expect(row.getByText("Pausa 10:00–10:15")).toBeVisible();
    await expect(row.getAllByText("Fora do funcionamento")).toHaveLength(2);
    await expect(row.getByText("07:00–12:00")).toBeVisible();
    await expect(row.getByText("08:00–19:00")).toBeVisible();
    await expect(row.getAllByText("Unidade fechada")).toHaveLength(1);
    const other = within(
      table.getByRole("row", { name: /^Dentista Nova Sala 2 Inativo/ }),
    );
    await expect(other.getAllByText("Não atende")).toHaveLength(7);
    await expect(
      canvas.getByText(/Há dias fora do funcionamento da unidade/),
    ).toBeVisible();
    await expect(
      table.queryByRole("columnheader", { name: "Ações" }),
    ).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});

export const Carregando = meta.story({
  name: "EQ-18 quem atende em espera",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(team, async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando dentistas…" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
  },
});

export const SemDentistas = meta.story({
  name: "EQ-18 unidade sem dentistas orienta o vínculo",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(team, () => HttpResponse.json([])),
      http.get("/api/v1/dentists", () => HttpResponse.json([])),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        "Nenhum dentista atende nesta unidade ainda. Use Vincular dentista para começar.",
      ),
    ).toBeVisible();
    const link = canvas.getByRole("button", { name: "Vincular dentista" });
    await userEvent.click(link);
    const dialog = within(
      await canvas.findByRole("dialog", { name: "Vincular dentista" }),
    );
    await expect(
      dialog.getByText(/O dentista passa a atender em Unidade Centro/),
    ).toBeInTheDocument();
    // Fechar sem preencher descarta o modal sem pedir confirmação.
    await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(link).toHaveFocus());
  },
});

export const SemDentistasEmLeitura = meta.story({
  name: "UI-06 unidade sem dentistas em leitura",
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(http.get(team, () => HttpResponse.json([])));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Nenhum dentista atende nesta unidade ainda."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Vincular dentista" }),
    ).toBeNull();
  },
});

export const SemFuncionamento = meta.story({
  name: "EQ-18 expediente exige funcionamento da unidade",
  args: {
    limits: { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null, 7: null },
  },
  beforeEach: ({ msw }) => {
    msw.use(http.get(team, () => HttpResponse.json([newcomer])));
  },
  play: async ({ canvas }) => {
    const edit = await canvas.findByRole("button", {
      name: "Editar expediente de Dentista Nova",
    });
    await expect(edit).toBeDisabled();
    await expect(edit).toHaveAttribute(
      "title",
      "Defina o funcionamento primeiro",
    );
    await expect(
      canvas.queryByText(/Há dias fora do funcionamento/),
    ).toBeNull();
  },
});

export const EditaExpediente = meta.story({
  name: "EQ-18 edita expediente, recusa fora do funcionamento e recupera",
  beforeEach: ({ msw }) => {
    let hours = dentist.hours;
    sent = [];
    msw.use(
      http.get(team, () =>
        HttpResponse.json([{ ...dentist, hours }, newcomer]),
      ),
      http.put(
        "/api/v1/dentists/dentista-qa/units/" + unit.id + "/hours",
        async ({ request }) => {
          const week = (await request.json()) as {
            step: number;
            days: (typeof hours)[number][];
          };
          sent.push(week);
          if (sent.length === 1) {
            await expect(week.days[0].closes).toBe(780);
            return HttpResponse.json(
              {
                title:
                  "O expediente do dentista deve ficar dentro do funcionamento da unidade.",
                code: "outside_unit_hours",
              },
              { status: 400 },
            );
          }
          await expect(week).toEqual({
            step: 15,
            days: [
              {
                weekday: 1,
                opens: 480,
                closes: 720,
                breakStart: 600,
                breakEnd: 615,
              },
            ],
          });
          hours = week.days.map((row) => ({
            ...row,
            unitId: unit.id,
            step: week.step,
          }));
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Editar expediente de Dentista QA",
      }),
    );
    const form = within(
      await canvas.findByRole("dialog", { name: "Expediente de Dentista QA" }),
    );
    await expect(
      form.getByText(/Em Unidade Centro\. Marque os dias de atendimento/),
    ).toBeInTheDocument();
    const step = form.getByLabelText(/Intervalo entre horários/);
    await expect(step).toHaveValue(20);
    await userEvent.clear(step);
    await userEvent.type(step, "15");
    const end = form.getByLabelText("Fim na segunda");
    await userEvent.clear(end);
    // Sem o fim do dia, o expediente não chega à API.
    await userEvent.click(
      form.getByRole("button", { name: "Salvar expediente" }),
    );
    await expect(end).toBeInvalid();
    await expect(sent).toHaveLength(0);
    await userEvent.type(end, "13:00");
    await userEvent.type(
      form.getByLabelText("Início da pausa na segunda"),
      "10:00",
    );
    await userEvent.type(
      form.getByLabelText("Fim da pausa na segunda"),
      "10:15",
    );
    const save = form.getByRole("button", { name: "Salvar expediente" });
    await userEvent.click(save);
    await expect(await form.findByRole("alert")).toHaveTextContent(
      "O expediente do dentista deve ficar dentro do funcionamento da unidade.",
    );
    await userEvent.clear(end);
    await userEvent.type(end, "12:00");
    // O <dialog> avisa quando termina de fechar; só então outro expediente abre.
    const dialog = canvas.getByRole("dialog", {
      name: "Expediente de Dentista QA",
    });
    const closed = new Promise((done) =>
      dialog.addEventListener("close", done, { once: true }),
    );
    await userEvent.click(save);
    await expect(
      await body().findByText("Expediente salvo."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: "Expediente de Dentista QA" }),
      ).toBeNull(),
    );
    await expect(await canvas.findByText("Pausa 10:00–10:15")).toBeVisible();
    await expect(sent).toHaveLength(2);
    await closed;
    // Sem expediente salvo, o intervalo começa no padrão da clínica.
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Editar expediente de Dentista Nova",
      }),
    );
    const fresh = within(
      await canvas.findByRole("dialog", {
        name: "Expediente de Dentista Nova",
      }),
    );
    await expect(fresh.getByLabelText(/Intervalo entre horários/)).toHaveValue(
      30,
    );
    await userEvent.click(fresh.getByRole("button", { name: "Fechar" }));
    // O foco volta a quem abriu o modal quando ele termina de fechar.
    await waitFor(() =>
      expect(
        canvas.getByRole("button", {
          name: "Editar expediente de Dentista Nova",
        }),
      ).toHaveFocus(),
    );
  },
});

export const VinculaDentista = meta.story({
  name: "EQ-17 vincula dentista à unidade com falha e nova tentativa",
  beforeEach: ({ msw }) => {
    let linked = [dentist];
    let attempts = 0;
    msw.use(
      http.get(team, () => HttpResponse.json(linked)),
      http.get("/api/v1/dentists", () =>
        HttpResponse.json([
          { id: dentist.dentistId, name: dentist.name, state: "active" },
          { id: newcomer.dentistId, name: newcomer.name, state: "active" },
        ]),
      ),
      http.put(
        "/api/v1/dentists/dentista-nova/units/" + unit.id,
        async ({ request }) => {
          await expect(await request.json()).toEqual({ room: "Sala 3" });
          if (++attempts === 1)
            return HttpResponse.json(
              { title: "Vínculo indisponível no momento." },
              { status: 503 },
            );
          linked = [...linked, { ...newcomer, room: "Sala 3" }];
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
  },
  play: async ({ canvas }) => {
    await canvas.findByRole("row", { name: /^Dentista QA/ });
    await userEvent.click(
      canvas.getByRole("button", { name: "Vincular dentista" }),
    );
    const dialog = within(
      await canvas.findByRole("dialog", { name: "Vincular dentista" }),
    );
    const list = await openList(dialog, "Dentista");
    await expect(
      await list.findByRole("option", { name: "Dentista Nova" }),
    ).toBeInTheDocument();
    await expect(
      list.queryByRole("option", { name: "Dentista QA" }),
    ).toBeNull();
    await userEvent.click(list.getByRole("option", { name: "Dentista Nova" }));
    await userEvent.type(dialog.getByLabelText("Sala"), "Sala 3");
    const submit = dialog.getByRole("button", { name: "Vincular dentista" });
    await userEvent.click(submit);
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Vínculo indisponível no momento.",
    );
    await userEvent.click(submit);
    await expect(
      await body().findByText("Dentista vinculado."),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("row", { name: /^Dentista Nova Sala 3/ }),
    ).toBeVisible();
  },
});
