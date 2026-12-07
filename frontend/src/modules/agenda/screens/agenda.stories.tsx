import { delay, http, HttpResponse } from "msw";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Actor, ApiSchema, Quote, Visit } from "@/shared/api";
import { dateTime } from "@/shared/lib";
import { Agenda } from "./agenda";

const root = "/api/v1";
const admin: Actor = {
  id: "gestor-qa",
  role: "admin",
  clinicId: "clinica-qa",
  dentistId: null,
  notesAccess: false,
};
const date = "2099-03-10";
const start = date + "T13:00:00Z";
const end = date + "T13:30:00Z";
const slots = [{ start, end, busyStart: start, busyEnd: end }];
const context = {
  dentistId: "dentista-qa",
  patientId: "paciente-qa",
  unitId: "unidade-qa",
  procedureId: "procedimento-qa",
  mode: "private",
};
const quote: Quote = {
  key: "cotacao-1",
  mode: "private",
  planId: null,
  planName: null,
  amount: 85,
  currency: "BRL",
  duration: 30,
  source: "base",
  tableId: null,
  tableName: null,
};
const visit: Visit = {
  ...context,
  id: "consulta-qa",
  start,
  end,
  busyStart: start,
  busyEnd: end,
  duration: 30,
  status: "scheduled",
  planId: null,
  planName: null,
  amount: 85,
  currency: "BRL",
  priceSource: "base",
  priceTableId: null,
  priceTableName: null,
  source: "phone",
  notes: "Observação sintética",
  patientName: "Paciente QA",
  dentistName: "Dentista QA",
  unitName: "Unidade QA",
  procedureName: "Avaliação QA",
};
const patient = {
  id: context.patientId,
  name: visit.patientName,
  dentistId: context.dentistId,
  state: "active",
};
const references = [
  http.get(root + "/dentists", () =>
    HttpResponse.json([
      { id: context.dentistId, name: visit.dentistName, state: "active" },
    ]),
  ),
  http.get(root + "/units", () =>
    HttpResponse.json([
      { id: context.unitId, name: visit.unitName, active: true },
    ]),
  ),
  http.get(root + "/procedures", () =>
    HttpResponse.json([
      { id: context.procedureId, name: visit.procedureName, active: true },
    ]),
  ),
  http.get(root + "/patients", () => HttpResponse.json([patient])),
];
const clinic = { actor: admin, writable: true, zone: "America/Sao_Paulo" };
/**
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({ title: "Módulos/Agenda", component: Agenda });

type Canvas = ReturnType<typeof within>;

/** Abre o campo de escolha com busca e clica na opção pelo nome. */
async function selectOption(
  canvas: Canvas,
  label: string,
  option: string | RegExp,
) {
  const input = canvas.getByLabelText(label);
  await userEvent.click(input);
  const list = await waitFor(() => {
    const element = document.getElementById(
      input.getAttribute("aria-controls") ?? "",
    );
    if (!element) throw new Error("Lista de " + label + " fechada.");
    return element;
  });
  await userEvent.click(
    await within(list).findByRole("option", { name: option }),
  );
}

/**
 * Encontra o modal aberto. O navegador avisa o fechamento numa tarefa
 * seguinte, e só então o foco volta a quem o abriu; `closed` espera esse aviso.
 */
async function opened(canvas: Canvas, name: string) {
  const element = await canvas.findByRole("dialog", { name });
  const closed = new Promise<void>((resolve) =>
    element.addEventListener("close", () => resolve(), { once: true }),
  );
  return { dialog: within(element), closed };
}

/** O modal fechou e devolveu o foco ao botão que o abriu. */
async function closedBackTo(
  canvas: Canvas,
  closed: Promise<void>,
  opener: string,
) {
  await closed;
  await expect(canvas.getByRole("button", { name: opener })).toHaveFocus();
}

/** Conclui a saída do aviso passageiro, como faria o fim da animação. */
async function dismissToast(text: string) {
  const notice = await within(document.body).findByText(text, {
    selector: ".toast",
  });
  fireEvent.animationEnd(notice, { animationName: "toast-out" });
  await waitFor(() =>
    expect(
      within(document.body).queryByText(text, { selector: ".toast" }),
    ).toBeNull(),
  );
}

const slotLabel = dateTime(start, clinic.zone);

export const ReservarERemarcar = meta.story({
  name: "UI-04 consulta horários, reconfirma preço e remarca",
  args: clinic,
  beforeEach: ({ msw }) => {
    let requests = 0;
    let reservations = 0;
    let current: Visit | undefined;
    const updated = {
      ...quote,
      key: "cotacao-2",
      amount: 92,
      tableName: "Tabela QA",
    };
    msw.use(
      ...references,
      http.get(root + "/appointments", () =>
        HttpResponse.json(current ? [current] : []),
      ),
      http.get(root + "/appointments/" + visit.id + "/history", () =>
        HttpResponse.json([
          {
            id: 1,
            actorId: admin.id,
            actorName: null,
            action: "created",
            status: "scheduled",
            createdAt: start,
            prior: null,
            updated: '{"source":"phone"}',
            reason: null,
          },
        ]),
      ),
      http.post(root + "/patients/search", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          search: "Paciente",
          dentistId: context.dentistId,
        });
        return HttpResponse.json([patient]);
      }),
      http.post(root + "/availability", async ({ request }) => {
        requests++;
        const body = (await request.json()) as ApiSchema<"AvailabilityInput">;
        await expect(body.context.patientId).toBe(context.patientId);
        return HttpResponse.json({
          quote:
            requests < 3
              ? quote
              : { ...updated, mode: "insurance", planName: "Convênio QA" },
          slots: requests === 1 ? [] : slots,
        });
      }),
      http.post(root + "/appointments", async ({ request }) => {
        reservations++;
        const body = (await request.json()) as ApiSchema<"BookInput">;
        if (reservations === 1) {
          await expect(body.quoteKey).toBe(quote.key);
          return HttpResponse.json(
            {
              title: "A cotação mudou",
              code: "quote_changed",
              quote: updated,
              alternatives: slots,
            },
            { status: 409 },
          );
        }
        await expect(body).toMatchObject({
          start,
          quoteKey: updated.key,
          source: "phone",
        });
        current = { ...visit, amount: updated.amount };
        return HttpResponse.json(current, { status: 201 });
      }),
      http.put(root + "/appointments/" + visit.id, async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          context: { mode: "insurance" },
          quoteKey: updated.key,
        });
        current = { ...visit, mode: "insurance", planName: "Convênio QA" };
        return HttpResponse.json(current);
      }),
      http.post(
        root + "/appointments/" + visit.id + "/status",
        async ({ request }) => {
          await expect(await request.json()).toMatchObject({
            action: "confirm",
          });
          current = { ...current!, status: "confirmed" };
          return HttpResponse.json(current);
        },
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Nova consulta" }),
    );
    const { dialog: booking, closed } = await opened(canvas, "Nova consulta");
    await selectOption(booking, "Dentista da consulta", "Dentista QA");
    // A busca de pacientes vai para a API com o dentista escolhido.
    await userEvent.type(
      booking.getByLabelText("Paciente da consulta"),
      "Paciente",
    );
    await userEvent.click(
      await booking.findByRole("option", { name: "Paciente QA" }),
    );
    await expect(booking.getByLabelText("Paciente da consulta")).toHaveValue(
      "Paciente QA",
    );
    await selectOption(booking, "Unidade da consulta", "Unidade QA");
    await selectOption(booking, "Procedimento da consulta", "Avaliação QA");
    await selectOption(booking, "Modalidade", "Particular");
    await selectOption(booking, "Origem", "Telefone");
    await userEvent.click(
      booking.getByRole("button", { name: "Consultar horários e preço" }),
    );
    await shown(await booking.findByText(/Nenhum horário disponível/));
    await userEvent.click(
      booking.getByRole("button", { name: "Consultar horários e preço" }),
    );
    await booking.findByLabelText("Horário disponível");
    await selectOption(booking, "Horário disponível", slotLabel);
    await userEvent.click(
      booking.getByRole("button", { name: "Reservar consulta" }),
    );
    await expect(await booking.findByRole("alert")).toHaveTextContent(
      "A cotação mudou",
    );
    await shown(booking.getByText(/Tabela QA/));
    await userEvent.click(
      booking.getByRole("button", { name: "Reservar consulta" }),
    );
    // A reserva fecha o modal, avisa e abre a consulta criada.
    await closedBackTo(canvas, closed, "Nova consulta");
    await dismissToast("Consulta salva.");
    const view = within(
      await canvas.findByRole("region", { name: "Consulta de Paciente QA" }),
    );
    await shown(view.getByText("Origem: Telefone"));
    await shown(await view.findByText("Dados anteriores e novos"));
    await userEvent.click(
      view.getByRole("button", { name: "Editar ou remarcar" }),
    );
    await userEvent.click(view.getByRole("button", { name: "Fechar edição" }));
    await userEvent.click(
      view.getByRole("button", { name: "Editar ou remarcar" }),
    );
    await selectOption(view, "Paciente da consulta", "Paciente QA");
    await selectOption(view, "Modalidade", "Convênio");
    await userEvent.click(
      view.getByRole("button", { name: "Consultar horários e preço" }),
    );
    await shown(
      await view.findByText(/consulta mantém as condições originais/),
    );
    await view.findByLabelText("Horário disponível");
    await selectOption(view, "Horário disponível", slotLabel);
    await userEvent.click(
      view.getByRole("button", { name: "Confirmar alteração" }),
    );
    await waitFor(() =>
      expect(
        view.queryByRole("button", { name: "Confirmar alteração" }),
      ).toBeNull(),
    );
    await shown(await view.findByText("Modalidade: Convênio"));
    await shown(canvas.getByText("Consulta salva."));
    await selectOption(view, "Ação da consulta", "Confirmar");
    await userEvent.click(view.getByRole("button", { name: "Aplicar ação" }));
    await shown(await view.findByText("Confirmada"));
  },
});

export const BloqueiosDoDentista = meta.story({
  name: "AG-02 a AG-04 dentista bloqueia e libera horário próprio",
  args: {
    ...clinic,
    actor: { ...admin, role: "dentist", dentistId: context.dentistId },
  },
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    const block = {
      id: "bloqueio-qa",
      dentistId: context.dentistId,
      unitId: null,
      start,
      end,
      reason: "Indisponível",
    };
    let stored = false;
    msw.use(
      ...references,
      http.get(root + "/appointments", () =>
        HttpResponse.json([{ ...visit, notes: null }]),
      ),
      http.get(root + "/appointments/" + visit.id + "/history", () =>
        HttpResponse.json([]),
      ),
      http.get(root + "/schedule-blocks", async ({ request }) => {
        await delay(80);
        await expect(new URL(request.url).searchParams.get("dentistId")).toBe(
          context.dentistId,
        );
        return HttpResponse.json(stored ? [block] : []);
      }),
      http.post(root + "/schedule-blocks", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          dentistId: context.dentistId,
          unitId: null,
          reason: block.reason,
        });
        stored = true;
        return HttpResponse.json({ id: block.id }, { status: 201 });
      }),
      http.delete(root + "/schedule-blocks/" + block.id, () => {
        stored = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: "Nova consulta" }),
    ).toBeNull();
    await userEvent.click(
      await canvas.findByRole("button", { name: visit.patientName }),
    );
    await shown(await canvas.findByText("Sem eventos registrados."));
    await expect(
      canvas.queryByRole("button", { name: "Editar ou remarcar" }),
    ).toBeNull();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Novo bloqueio" }),
    );
    const { dialog, closed } = await opened(canvas, "Novo bloqueio");
    await userEvent.type(
      dialog.getByLabelText("Início do bloqueio"),
      date + "T10:00",
    );
    await userEvent.type(
      dialog.getByLabelText("Fim do bloqueio"),
      date + "T10:30",
    );
    await userEvent.type(
      dialog.getByLabelText("Motivo do bloqueio"),
      "Indisponível",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Adicionar bloqueio" }),
    );
    await canvas.findByText(/10:00.*Indisponível/);
    await closedBackTo(canvas, closed, "Novo bloqueio");
    await selectOption(canvas, "Bloqueio", /^Indisponível · /);
    await userEvent.click(
      canvas.getByRole("button", { name: "Remover bloqueio" }),
    );
    await shown(await canvas.findByText("Sem bloqueios neste dia."));
  },
});

export const Leitura = meta.story({
  name: "UI-04 filtros e histórico disponível sem mutações",
  args: { ...clinic, actor: { ...admin, role: "reception" }, writable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      ...references,
      http.get(root + "/schedule-blocks", () => HttpResponse.json([])),
      http.get(root + "/appointments", async ({ request }) => {
        await delay(100);
        const status = new URL(request.url).searchParams.get("status");
        return HttpResponse.json(status === "absent" ? [] : [visit]);
      }),
      http.get(root + "/appointments/" + visit.id + "/history", () =>
        HttpResponse.json([
          {
            id: 2,
            createdAt: start,
            status: "estado externo",
            actorName: "Recepção QA",
            reason: "Revisão",
            prior: null,
            updated: null,
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    const list = within(
      canvas.getByRole("region", { name: "Calendário diário" }),
    );
    await selectOption(list, "Dentista", "Dentista QA");
    await selectOption(list, "Unidade", "Unidade QA");
    await selectOption(list, "Situação", "Falta");
    await shown(
      await canvas.findByText("Sem consultas para os filtros escolhidos."),
    );
    await selectOption(list, "Situação", "Todas");
    await userEvent.clear(list.getByLabelText("Dia da agenda"));
    await userEvent.type(list.getByLabelText("Dia da agenda"), date);
    await userEvent.click(
      await list.findByRole("button", { name: visit.patientName }),
    );
    await shown(
      await canvas.findByText(/estado externo · Recepção QA Revisão/),
    );
    await expect(
      canvas.queryByRole("button", { name: "Aplicar ação" }),
    ).toBeNull();
    await selectOption(canvas, "Dentista do bloqueio", "Dentista QA");
    await expect(
      canvas.queryByRole("button", { name: "Novo bloqueio" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Nova consulta" }),
    ).toBeNull();
    await userEvent.click(list.getByRole("button", { name: "Próxima semana" }));
    await expect(
      canvas.queryByRole("region", { name: "Consulta de Paciente QA" }),
    ).toBeNull();
    await expect(list.getByLabelText("Dentista")).toHaveValue("Dentista QA");
  },
});

export const AtalhoNovaConsulta = meta.story({
  name: "UI-04 atalho do painel abre o cadastro e limpa o endereço ao fechar",
  args: clinic,
  beforeEach: ({ msw }) => {
    msw.use(
      ...references,
      http.get(root + "/appointments", () => HttpResponse.json([])),
    );
    // O painel chega à agenda com #nova-consulta no endereço.
    const previous = window.location.href;
    const url = new URL(previous);
    url.hash = "nova-consulta";
    window.history.replaceState(null, "", url);
    return () => window.history.replaceState(null, "", previous);
  },
  play: async ({ canvas }) => {
    const { dialog, closed } = await opened(canvas, "Nova consulta");
    await shown(dialog.getByLabelText("Dentista da consulta"));
    await expect(
      await canvas.findByText("Sem consultas para os filtros escolhidos."),
    ).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
    await closed;
    // Recarregar a página depois de fechar não reabre o cadastro.
    await expect(window.location.hash).toBe("");
    await expect(
      canvas.queryByRole("dialog", { name: "Nova consulta" }),
    ).toBeNull();
  },
});
