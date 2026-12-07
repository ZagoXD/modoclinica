import { expect, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WeekStrip, WeekStripSkeleton } from "./week-strip";

const days = [
  { weekday: 1, opens: 480, closes: 1080 },
  { weekday: 6, opens: 480, closes: 720 },
  { weekday: 7, opens: null, closes: null },
];

const meta = preview.meta({
  title: "Componentes de domínio/Clínica/Semana da unidade",
});

export const Completa = meta.story({
  name: "EQ-04 funcionamento semanal com dias fechados",
  render: () => <WeekStrip days={days} />,
  play: async ({ canvas }) => {
    const week = within(
      canvas.getByRole("list", { name: "Funcionamento semanal" }),
    );
    await expect(week.getAllByRole("listitem")).toHaveLength(7);
    await expect(
      week.getByRole("listitem", { name: "Segunda, 08:00 às 18:00" }),
    ).toBeVisible();
    await expect(
      week.getByRole("listitem", { name: "Sábado, 08:00 às 12:00" }),
    ).toBeVisible();
    // Sem registro e com horário nulo, o dia aparece fechado.
    const tuesday = week.getByRole("listitem", { name: "Terça, fechada" });
    await expect(tuesday).toHaveTextContent("Fechada");
    await expect(tuesday).toHaveClass("is-closed");
    await expect(
      week.getByRole("listitem", { name: "Domingo, fechada" }),
    ).toHaveTextContent("Fechada");
  },
});

export const Compacta = meta.story({
  name: "EQ-04 funcionamento semanal compacto no cartão",
  render: () => (
    <WeekStrip days={days} compact label="Funcionamento da Unidade QA" />
  ),
  play: async ({ canvas }) => {
    const week = canvas.getByRole("list", {
      name: "Funcionamento da Unidade QA",
    });
    await expect(week).toHaveClass("is-compact");
    const sunday = within(week).getByRole("listitem", {
      name: "Domingo, fechada",
    });
    await expect(sunday).toHaveTextContent("—");
    await expect(sunday).not.toHaveTextContent("Fechada");
  },
});

export const EmEspera = meta.story({
  name: "EQ-04 semana em espera nos dois tamanhos",
  render: () => (
    <div role="status" aria-label="Carregando funcionamento…">
      <WeekStripSkeleton />
      <WeekStripSkeleton compact />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando funcionamento…" }),
    ).toBeVisible();
    const strips = canvasElement.querySelectorAll(".week-strip-skeleton");
    await expect(strips).toHaveLength(2);
    await expect(strips[0]).toHaveAttribute("aria-hidden", "true");
    await expect(strips[0]).not.toHaveClass("is-compact");
    await expect(strips[1]).toHaveClass("is-compact");
    for (const strip of strips)
      await expect(strip.querySelectorAll(".sk")).toHaveLength(7);
    await expect(canvas.queryByRole("list")).toBeNull();
  },
});
