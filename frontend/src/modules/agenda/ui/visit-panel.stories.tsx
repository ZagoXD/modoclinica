import { http, HttpResponse } from "msw";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { VisitPanel } from "./visit-panel";
import type { Visit } from "@/shared/api";
const start = "2099-03-10T13:00:00Z";
const end = "2099-03-10T13:30:00Z";
const visit: Visit = {
  id: "consulta-qa",
  patientId: "paciente-qa",
  dentistId: "dentista-qa",
  unitId: "unidade-qa",
  procedureId: "procedimento-qa",
  mode: "private",
  start,
  end,
  busyStart: start,
  busyEnd: end,
  duration: 30,
  status: "confirmed",
  planId: null,
  planName: null,
  amount: 85,
  currency: "BRL",
  priceSource: "base",
  priceTableId: null,
  priceTableName: null,
  source: "phone",
  notes: null,
  patientName: "Paciente QA",
  dentistName: "Dentista QA",
  unitName: "Unidade Centro",
  procedureName: "Avaliação",
};

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Detalhes da consulta",
  component: VisitPanel,
});

export const Confirmada = meta.story({
  args: {
    visit,
    canBook: true,
    isAdmin: true,
    writable: true,
    zone: "America/Sao_Paulo",
    onChanged: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/appointments/consulta-qa/history", () =>
        HttpResponse.json([
          {
            id: 1,
            actorId: "dentista-qa",
            actorName: "Dentista QA",
            action: "confirmed",
            status: "confirmed",
            createdAt: start,
            prior: null,
            updated: null,
            reason: null,
          },
        ]),
      ),
      http.post(
        "/api/v1/appointments/consulta-qa/status",
        async ({ request }) => {
          const { action } = (await request.json()) as { action: string };
          if (action === "cancel")
            return HttpResponse.json({ ...visit, status: "cancelled" });
          return HttpResponse.json(
            { title: "Ação indisponível para esta consulta." },
            { status: 409 },
          );
        },
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Origem: Telefone")).toBeVisible();
    await expect(
      await canvas.findByRole("region", { name: "Linha do tempo" }),
    ).toBeVisible();
    await expect(
      await canvas.findByText(/^.+Confirmada · Dentista QA$/),
    ).toBeVisible();
  },
});

export const HistoricoVazioSomenteLeitura = meta.story({
  args: {
    visit: { ...visit, status: "completed" },
    canBook: false,
    isAdmin: false,
    writable: false,
    zone: "America/Sao_Paulo",
    onChanged: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/appointments/consulta-qa/history", () =>
        HttpResponse.json([]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Sem eventos registrados."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aplicar ação" }),
    ).toBeNull();
  },
});
