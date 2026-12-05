import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Actor, ApiSchema, Quote, Visit } from "@/shared/api";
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
const meta = preview.meta({ title: "Módulos/Agenda", component: Agenda });

async function selectOption(
  canvas: ReturnType<typeof within>,
  label: string,
  option: string,
) {
  const value = await waitFor(() =>
    within(canvas.getByLabelText(label)).getByRole("option", { name: option }),
  );
  await userEvent.selectOptions(canvas.getByLabelText(label), value);
}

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
    const booking = within(
      canvas.getByRole("region", { name: "Nova consulta" }),
    );
    await selectOption(booking, "Dentista da consulta", "Dentista QA");
    await userEvent.type(
      booking.getByLabelText("Filtrar pacientes da consulta"),
      "Paciente",
    );
    await userEvent.click(booking.getByRole("button", { name: "Filtrar" }));
    await selectOption(booking, "Paciente da consulta", "Paciente QA");
    await selectOption(booking, "Unidade da consulta", "Unidade QA");
    await selectOption(booking, "Procedimento da consulta", "Avaliação QA");
    await selectOption(booking, "Modalidade", "Particular");
    await selectOption(booking, "Origem", "Telefone");
    await userEvent.click(
      booking.getByRole("button", { name: "Consultar horários e preço" }),
    );
    await expect(
      await booking.findByText(/Nenhum horário disponível/),
    ).toBeVisible();
    await userEvent.click(
      booking.getByRole("button", { name: "Consultar horários e preço" }),
    );
    await userEvent.selectOptions(
      await booking.findByLabelText("Horário disponível"),
      start,
    );
    await userEvent.click(
      booking.getByRole("button", { name: "Reservar consulta" }),
    );
    await expect(await booking.findByRole("alert")).toHaveTextContent(
      "A cotação mudou",
    );
    await expect(booking.getByText(/Tabela QA/)).toBeVisible();
    await userEvent.click(
      booking.getByRole("button", { name: "Reservar consulta" }),
    );
    const view = within(
      await canvas.findByRole("region", { name: "Consulta de Paciente QA" }),
    );
    await expect(view.getByText("Origem: Telefone")).toBeVisible();
    await expect(
      await view.findByText("Dados anteriores e novos"),
    ).toBeVisible();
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
    await expect(
      await view.findByText(/consulta mantém as condições originais/),
    ).toBeVisible();
    await userEvent.selectOptions(
      await view.findByLabelText("Horário disponível"),
      start,
    );
    await userEvent.click(
      view.getByRole("button", { name: "Confirmar alteração" }),
    );
    await waitFor(() =>
      expect(
        view.queryByRole("button", { name: "Confirmar alteração" }),
      ).toBeNull(),
    );
    await expect(await view.findByText("Modalidade: Convênio")).toBeVisible();
    await selectOption(view, "Ação da consulta", "Confirmar");
    await userEvent.click(view.getByRole("button", { name: "Aplicar ação" }));
    await expect(await view.findByText("Confirmada")).toBeVisible();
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
      canvas.queryByRole("region", { name: "Nova consulta" }),
    ).toBeNull();
    await userEvent.click(
      await canvas.findByRole("button", { name: visit.patientName }),
    );
    await expect(
      await canvas.findByText("Sem eventos registrados."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Editar ou remarcar" }),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Início do bloqueio"),
      date + "T10:00",
    );
    await userEvent.type(
      canvas.getByLabelText("Fim do bloqueio"),
      date + "T10:30",
    );
    await userEvent.type(
      canvas.getByLabelText("Motivo do bloqueio"),
      "Indisponível",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Bloquear horário" }),
    );
    await userEvent.selectOptions(
      await canvas.findByLabelText("Bloqueio"),
      "bloqueio-qa",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Remover bloqueio" }),
    );
    await expect(
      await canvas.findByText("Sem bloqueios neste dia."),
    ).toBeVisible();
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
    await expect(
      await canvas.findByText("Sem consultas para os filtros escolhidos."),
    ).toBeVisible();
    await userEvent.selectOptions(list.getByLabelText("Situação"), "");
    await userEvent.clear(list.getByLabelText("Dia da agenda"));
    await userEvent.type(list.getByLabelText("Dia da agenda"), date);
    await userEvent.click(
      await list.findByRole("button", { name: visit.patientName }),
    );
    await expect(
      await canvas.findByText(/estado externo · Recepção QA Revisão/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aplicar ação" }),
    ).toBeNull();
    await selectOption(canvas, "Dentista do bloqueio", "Dentista QA");
    await expect(
      canvas.queryByRole("button", { name: "Bloquear horário" }),
    ).toBeNull();
    await userEvent.click(list.getByRole("button", { name: "Próxima semana" }));
    await expect(
      canvas.queryByRole("region", { name: "Consulta de Paciente QA" }),
    ).toBeNull();
    await expect(list.getByLabelText("Dentista")).toHaveValue("dentista-qa");
  },
});
