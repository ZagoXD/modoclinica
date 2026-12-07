import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { UnitPage } from "./unit-page";

const unit = {
  id: "unidade-qa",
  code: "QA",
  name: "Unidade QA",
  address: "Rua QA",
  city: "São Paulo",
  uf: "SP",
  postalCode: null,
  phone: null,
  active: true,
};
const path = "/api/v1/units/" + unit.id;
const settings = {
  id: "clinica-qa",
  name: "Clínica QA",
  address: null,
  city: null,
  uf: null,
  postalCode: null,
  phone: null,
  timeZone: "America/Sao_Paulo",
  slotMinutes: 20,
  bufferBefore: 0,
  bufferAfter: 0,
  description: null,
  bookingInstructions: null,
  cancellationPolicy: null,
};

const meta = preview.meta({
  title: "Módulos/Clínica/Página da unidade",
  component: UnitPage,
  args: { id: unit.id, editable: true },
  parameters: { nextjs: { appDirectory: true } },
});

export const Carregando = meta.story({
  name: "EQ-03 página da unidade em espera",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", async () => {
        await delay("infinite");
        return HttpResponse.json([]);
      }),
      http.get(path + "/hours", () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando unidade…" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Unidades" }),
    ).toHaveAttribute("href", "/configuracoes/unidades");
  },
});

export const NaoEncontrada = meta.story({
  name: "EQ-03 unidade inexistente volta para a lista",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", () => HttpResponse.json([])),
      http.get(path + "/hours", () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Unidade não encontrada."),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvas.getByRole("link", { name: "Unidades" })).toBeVisible();
  },
});

export const FalhaAoCarregar = meta.story({
  name: "EQ-03 falha ao carregar a unidade",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", () =>
        HttpResponse.json(
          { title: "Unidades indisponíveis." },
          { status: 503 },
        ),
      ),
      http.get(path + "/hours", () =>
        HttpResponse.json({ weekly: [], exceptions: [] }),
      ),
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Unidades indisponíveis.",
    );
    await expect(canvas.queryByText("Unidade não encontrada.")).toBeNull();
  },
});

export const InativaComContato = meta.story({
  name: "EQ-03 unidade inativa com contato, funcionamento e intervalo padrão",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", () =>
        HttpResponse.json([
          {
            ...unit,
            active: false,
            postalCode: "01000-000",
            phone: "(11) 4000-0000",
          },
        ]),
      ),
      http.get(path + "/hours", () =>
        HttpResponse.json({
          weekly: [
            { weekday: 1, opens: 480, closes: 1080 },
            { weekday: 7, opens: null, closes: null },
          ],
          exceptions: [],
        }),
      ),
      http.get("/api/v1/clinic/settings", () => HttpResponse.json(settings)),
      http.get(path + "/dentists", () =>
        HttpResponse.json([
          {
            dentistId: "dentista-qa",
            name: "Dentista QA",
            state: "active",
            room: null,
            hours: [],
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    const hero = within(
      await canvas.findByRole("region", { name: /^Unidade QA/ }),
    );
    await expect(hero.getByText("Inativo")).toBeVisible();
    await expect(
      hero.getByText(/CEP 01000-000 · \(11\) 4000-0000/),
    ).toBeVisible();
    await expect(hero.getByText("Código QA")).toBeVisible();
    const edit = hero.getByRole("button", { name: "Editar dados" });
    await userEvent.click(edit);
    const data = within(
      await canvas.findByRole("dialog", { name: "Editar dados da unidade" }),
    );
    await expect(data.getByLabelText("CEP")).toHaveValue("01000-000");
    await expect(data.getByLabelText("Unidade ativa")).not.toBeChecked();
    await userEvent.click(data.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(edit).toHaveFocus());
    const hours = within(canvas.getByRole("region", { name: "Funcionamento" }));
    await expect(
      await hours.findByRole("listitem", { name: "Domingo, fechada" }),
    ).toBeVisible();
    await userEvent.click(
      hours.getByRole("button", { name: "Editar funcionamento" }),
    );
    const week = within(
      await canvas.findByRole("dialog", {
        name: "Funcionamento de Unidade QA",
      }),
    );
    await expect(week.getByRole("checkbox", { name: "Segunda" })).toBeChecked();
    await expect(
      week.getByRole("checkbox", { name: "Domingo" }),
    ).not.toBeChecked();
    await userEvent.click(week.getByRole("button", { name: "Fechar" }));
    // O foco volta a quem abriu o modal quando ele termina de fechar.
    await waitFor(() =>
      expect(
        hours.getByRole("button", { name: "Editar funcionamento" }),
      ).toHaveFocus(),
    );
    const team = within(canvas.getByRole("region", { name: "Quem atende" }));
    await userEvent.click(
      await team.findByRole("button", {
        name: "Editar expediente de Dentista QA",
      }),
    );
    const schedule = within(
      await canvas.findByRole("dialog", { name: "Expediente de Dentista QA" }),
    );
    await expect(
      schedule.getByLabelText(/Intervalo entre horários/),
    ).toHaveValue(20);
  },
});
