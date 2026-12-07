import { expect, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WeekSummary } from "./dentist-week";

const hour = (
  weekday: number,
  opens: number,
  closes: number,
  pause: [number, number] | null = null,
) => ({
  unitId: "unidade-centro",
  weekday,
  opens,
  closes,
  step: 30,
  breakStart: pause?.[0] ?? null,
  breakEnd: pause?.[1] ?? null,
});
const units = [
  { value: "unidade-centro", label: "Unidade Centro", room: "Sala 2" },
  { value: "unidade-sul", label: "Unidade Sul", room: null },
];
const hours = [hour(1, 480, 1080, [720, 780]), hour(3, 540, 720)];

const meta = preview.meta({
  title: "Componentes de domínio/Equipe/Semana do dentista",
  component: WeekSummary,
  args: { hours, units, editable: true },
});

export const PorUnidade = meta.story({
  name: "EQ-19 resumo da semana por unidade com caminho para editar",
  play: async ({ canvas }) => {
    const center = within(
      canvas.getByRole("region", { name: "Expediente em Unidade Centro" }),
    );
    await expect(
      center.getByRole("heading", { name: /Unidade Centro\s*Sala 2/ }),
    ).toBeVisible();
    await expect(
      center.getByRole("link", { name: "Editar na unidade" }),
    ).toHaveAttribute("href", "/configuracoes/unidades/unidade-centro");
    const monday = center.getByText("Segunda").closest("div");
    await expect(monday).toHaveTextContent("08:00 – 18:00");
    await expect(monday).toHaveTextContent("Pausa 12:00 – 13:00");
    const wednesday = center.getByText("Quarta").closest("div");
    await expect(wednesday).toHaveTextContent("09:00 – 12:00");
    await expect(wednesday).not.toHaveTextContent("Pausa");
    const tuesday = center.getByText("Terça").closest("div");
    await expect(tuesday).toHaveTextContent("Não atende");
    await expect(tuesday).toHaveClass("is-off");
    const south = within(
      canvas.getByRole("region", { name: "Expediente em Unidade Sul" }),
    );
    await expect(
      south.getByText("Sem expediente nesta unidade."),
    ).toBeVisible();
    await expect(
      south.getByRole("heading", { name: "Unidade Sul" }),
    ).toBeVisible();
  },
});

export const EmLeitura = meta.story({
  name: "UI-06 resumo da semana do dentista em leitura",
  args: { editable: false },
  play: async ({ canvas }) => {
    const links = canvas.getAllByRole("link", { name: "Ver na unidade" });
    await expect(links).toHaveLength(2);
    await expect(links[1]).toHaveAttribute(
      "href",
      "/configuracoes/unidades/unidade-sul",
    );
    await expect(
      canvas.queryByRole("link", { name: "Editar na unidade" }),
    ).toBeNull();
  },
});

export const SemUnidade = meta.story({
  name: "EQ-17 dentista sem unidade orienta o vínculo",
  args: { hours: [], units: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "Vincule uma unidade para definir onde e quando o dentista atende.",
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole("link")).toBeNull();
  },
});
