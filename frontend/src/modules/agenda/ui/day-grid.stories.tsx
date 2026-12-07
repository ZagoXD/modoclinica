import { expect, fn, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import type { Visit } from "@/shared/api";
import { DayGrid } from "./day-grid";

const zone = "America/Sao_Paulo";
const base: Visit = {
  id: "consulta-qa",
  dentistId: "dentista-qa",
  patientId: "paciente-qa",
  unitId: "unidade-qa",
  procedureId: "procedimento-qa",
  mode: "private",
  start: "2099-03-10T12:00:00Z",
  end: "2099-03-10T12:30:00Z",
  busyStart: "2099-03-10T12:00:00Z",
  busyEnd: "2099-03-10T12:30:00Z",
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
  notes: null,
  patientName: "Paciente QA",
  dentistName: "Dentista QA",
  unitName: "Unidade QA",
  procedureName: "Avaliação QA",
};
function visit(
  id: string,
  patientName: string,
  start: string,
  end: string,
  status = "scheduled",
): Visit {
  return {
    ...base,
    id,
    patientName,
    start,
    end,
    busyStart: start,
    busyEnd: end,
    status,
  };
}

// 09:00 e 09:15 se sobrepõem e vão para faixas diferentes; 10:00 reaproveita a
// primeira faixa. Os horários são de São Paulo (UTC-3).
const overlapping = [
  visit(
    "consulta-b",
    "Paciente Sobreposto",
    "2099-03-10T12:15:00Z",
    "2099-03-10T12:45:00Z",
    "confirmed",
  ),
  visit(
    "consulta-a",
    "Paciente Primeiro",
    "2099-03-10T12:00:00Z",
    "2099-03-10T12:30:00Z",
  ),
  visit(
    "consulta-c",
    "Paciente Seguinte",
    "2099-03-10T13:00:00Z",
    "2099-03-10T13:30:00Z",
    "cancelled",
  ),
];

// Uma consulta à meia-noite e outra que termina na virada do dia estendem a
// grade de 00:00 a 24:00; a situação desconhecida usa o tom neutro.
const wholeDay = [
  visit(
    "consulta-madrugada",
    "Paciente Madrugada",
    "2099-03-10T03:00:00Z",
    "2099-03-10T03:30:00Z",
    "completed",
  ),
  visit(
    "consulta-noite",
    "Paciente Noite",
    "2099-03-11T02:30:00Z",
    "2099-03-11T03:00:00Z",
    "estado externo",
  ),
];

const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Grade do dia",
  component: DayGrid,
  args: { visits: overlapping, zone, isToday: false, onSelect: fn() },
});

export const ConsultasSobrepostas = meta.story({
  name: "AG-01 grade distribui consultas sobrepostas e abre a escolhida",
  play: async ({ args, canvas, canvasElement }) => {
    const hours = canvasElement.querySelectorAll(".day-grid-hours li");
    await expect(hours).toHaveLength(10);
    await expect(hours[0]).toHaveTextContent("08:00");
    const events = within(canvasElement.querySelector(".day-grid-events")!);
    const items = events.getAllByRole("listitem");
    // As consultas aparecem em ordem de início, não na ordem recebida.
    await expect(
      items.map((item) => item.querySelector("button")?.textContent),
    ).toEqual([
      "Paciente Primeiro",
      "Paciente Sobreposto",
      "Paciente Seguinte",
    ]);
    await expect(items[0]).toHaveStyle({ top: "56px" });
    await expect(items[0].style.left).toBe("calc(0% + 4px)");
    await expect(items[1].style.left).toBe("calc(50% + 4px)");
    await expect(items[2].style.left).toBe("calc(0% + 4px)");
    await expect(items[1]).toHaveClass("ev-success");
    await expect(items[2]).toHaveClass("ev-cancelled");
    await expect(items[0]).toHaveTextContent("09:00 Avaliação QA, Dentista QA");
    await expect(items[2]).toHaveTextContent("Situação: Cancelada");
    await expect(
      canvas.getByRole("list", { name: "Legenda das situações" }),
    ).toHaveTextContent("Agendada");
    await expect(canvasElement.querySelector(".now-line")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Paciente Sobreposto" }),
    );
    await expect(args.onSelect).toHaveBeenCalledWith(overlapping[0]);
  },
});

export const DiaInteiroHoje = meta.story({
  name: "AG-01 grade estende o horário e marca a hora atual hoje",
  args: { visits: wholeDay, isToday: true },
  globals: { theme: "dark" },
  play: async ({ canvas, canvasElement }) => {
    const hours = canvasElement.querySelectorAll(".day-grid-hours li");
    await expect(hours).toHaveLength(24);
    await expect(hours[0]).toHaveTextContent("00:00");
    await expect(hours[23]).toHaveTextContent("23:00");
    // Com a grade cobrindo o dia todo, a linha da hora atual sempre aparece.
    await expect(canvasElement.querySelector(".now-line")).not.toBeNull();
    const night = canvas
      .getByRole("button", { name: "Paciente Noite" })
      .closest("li")!;
    await expect(night).toHaveClass("ev-neutral");
    await expect(night).toHaveTextContent("Situação: estado externo");
    await expect(night).toHaveStyle({ top: String(23.5 * 56) + "px" });
  },
});

export const DiaVazio = meta.story({
  name: "AG-01 grade sem consultas mostra o expediente padrão",
  args: { visits: [] },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll(".day-grid-hours li"),
    ).toHaveLength(10);
    await expect(
      within(canvasElement.querySelector(".day-grid-events")!).queryAllByRole(
        "listitem",
      ),
    ).toHaveLength(0);
  },
});
