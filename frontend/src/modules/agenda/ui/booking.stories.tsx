import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { ApiSchema, Visit } from "@/shared/api";
import { dateTime } from "@/shared/lib";
import { Booking } from "./booking";

const start = "2099-03-10T13:00:00Z";
const end = "2099-03-10T13:30:00Z";
const quote = {
  key: "cotacao-qa",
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
const insuranceQuote = {
  ...quote,
  mode: "insurance",
  amount: 0,
  planId: "plano-qa",
  planName: "Convênio QA",
  source: "insurance",
  tableId: "tabela-qa",
  tableName: "Tabela do convênio",
};
const slot = { start, end, busyStart: start, busyEnd: end };
const slotLabel = dateTime(start, "America/Sao_Paulo");
const patient = {
  id: "paciente-qa",
  name: "Paciente QA",
  dentistId: "dentista-qa",
  state: "active",
};

type Canvas = ReturnType<typeof within>;

/** Abre o campo de escolha com busca e clica na opção pelo nome. */
async function choose(scope: Canvas, label: string, option: string) {
  const input = scope.getByLabelText(label);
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
 * Painéis, alertas e modais entram com uma animação que parte da opacidade
 * zero: espera o elemento ficar visível em vez de conferir o primeiro quadro.
 */
async function shown(element: HTMLElement) {
  await waitFor(() => expect(element).toBeVisible());
}

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Formulário de consulta",
  component: Booking,
  args: {
    day: "2099-03-10",
    zone: "America/Sao_Paulo",
    dentists: [{ id: "dentista-qa", name: "Dentista QA", state: "active" }],
    units: [{ id: "unidade-qa", name: "Unidade Centro", active: true }],
    procedures: [{ id: "procedimento-qa", name: "Avaliação", active: true }],
    onSaved: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/patients", () => HttpResponse.json([patient])),
      http.post("/api/v1/patients/search", () => HttpResponse.json([patient])),
      http.post("/api/v1/availability", async ({ request }) => {
        const { context } =
          (await request.json()) as ApiSchema<"AvailabilityInput">;
        return HttpResponse.json({
          quote: context.mode === "insurance" ? insuranceQuote : quote,
          slots: [slot],
        });
      }),
      http.post("/api/v1/appointments", async ({ request }) => {
        const body = (await request.json()) as {
          context: Pick<
            Visit,
            "dentistId" | "patientId" | "unitId" | "procedureId" | "mode"
          >;
          start: string;
          source: string;
        };
        const quoted =
          body.context.mode === "insurance" ? insuranceQuote : quote;
        const visit: Visit = {
          ...body.context,
          ...slot,
          start: body.start,
          id: "consulta-qa",
          duration: 30,
          status: "scheduled",
          amount: quoted.amount,
          currency: "BRL",
          planId: quoted.planId,
          planName: quoted.planName,
          priceSource: quoted.source,
          priceTableId: quoted.tableId,
          priceTableName: quoted.tableName,
          source: body.source,
          notes: null,
          patientName: patient.name,
          dentistName: "Dentista QA",
          unitName: "Unidade Centro",
          procedureName: "Avaliação",
        };
        return HttpResponse.json(visit, { status: 201 });
      }),
    );
  },
});

export const NovaConsulta = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Consultar horários e preço" }),
    ).toBeDisabled();
    await choose(canvas, "Dentista da consulta", "Dentista QA");
    await userEvent.click(canvas.getByLabelText("Paciente da consulta"));
    await expect(
      await canvas.findByRole("option", { name: "Paciente QA" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Consultar horários e preço" }),
    ).toBeEnabled();
  },
});

async function quoteRequest(
  canvas: ReturnType<typeof within>,
  mode = "private",
) {
  await choose(canvas, "Dentista da consulta", "Dentista QA");
  await choose(canvas, "Paciente da consulta", patient.name);
  await choose(canvas, "Unidade da consulta", "Unidade Centro");
  await choose(canvas, "Procedimento da consulta", "Avaliação");
  await choose(
    canvas,
    "Modalidade",
    mode === "insurance" ? "Convênio" : "Particular",
  );
  await userEvent.click(
    canvas.getByRole("button", { name: "Consultar horários e preço" }),
  );
}

export const ConvenioComTarifaZero = meta.story({
  args: { onSaved: fn() },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/availability", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          context: { mode: "insurance", patientId: patient.id },
        });
        return HttpResponse.json({ quote: insuranceQuote, slots: [slot] });
      }),
    );
  },
  play: async ({ args, canvas }) => {
    await quoteRequest(canvas, "insurance");
    await shown(
      await canvas.findByText(/0,00.*Tabela do convênio.*Convênio QA/),
    );
    await choose(canvas, "Horário disponível", slotLabel);
    await userEvent.click(
      canvas.getByRole("button", { name: "Reservar consulta" }),
    );
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 0, planId: insuranceQuote.planId }),
      ),
    );
  },
});

export const ConvenioSemTarifaSimulado = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/availability", () =>
        HttpResponse.json(
          { title: "Não há tarifa para este convênio." },
          { status: 422 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await quoteRequest(canvas, "insurance");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não há tarifa para este convênio.",
    );
    await expect(
      canvas.queryByRole("button", { name: "Reservar consulta" }),
    ).toBeNull();
    await expect(canvas.getByLabelText("Modalidade")).toHaveValue("Convênio");
  },
});

export const ReservaParticular = meta.story({
  args: { onSaved: fn() },
  play: async ({ args, canvas }) => {
    await quoteRequest(canvas);
    await shown(await canvas.findByText(/85,00.*Preço-base/));
    await choose(canvas, "Horário disponível", slotLabel);
    await userEvent.click(
      canvas.getByRole("button", { name: "Reservar consulta" }),
    );
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ start, patientId: patient.id, amount: 85 }),
      ),
    );
  },
});

export const DiaSemVagas = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/availability", () =>
        HttpResponse.json({ quote, slots: [], reason: "dentist_off" }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await quoteRequest(canvas);
    // O motivo vindo da API explica o dia vazio e aponta onde ajustar.
    await shown(
      await canvas.findByText(
        /O dentista não atende nesta unidade neste dia da semana/,
      ),
    );
    await expect(
      canvas.queryByRole("button", { name: "Reservar consulta" }),
    ).toBeNull();
  },
});

export const ConflitoDeHorarioSimulado = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/appointments", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          start,
          quoteKey: quote.key,
          context: { patientId: patient.id },
        });
        return HttpResponse.json(
          { title: "Horário já ocupado.", alternatives: [] },
          { status: 409 },
        );
      }),
    );
  },
  play: async ({ args, canvas }) => {
    await quoteRequest(canvas);
    await shown(await canvas.findByText(/85,00.*Preço-base/));
    await choose(canvas, "Horário disponível", slotLabel);
    await userEvent.click(
      canvas.getByRole("button", { name: "Reservar consulta" }),
    );
    // O formulário de reserva some quando a API não retorna alternativas.
    await shown(await canvas.findByText(/Nenhum horário disponível/));
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Horário já ocupado.",
    );
    await expect(args.onSaved).not.toHaveBeenCalled();
    await expect(
      canvas.getByRole("button", { name: "Consultar horários e preço" }),
    ).toBeEnabled();
  },
});
