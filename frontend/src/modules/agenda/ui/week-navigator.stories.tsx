import { useState } from "react";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { WeekNavigator } from "./week-navigator";

const today = "2025-01-01";
const meta = preview.meta({
  title: "Componentes de domínio/Agenda/Navegação semanal",
  component: WeekNavigator,
  args: { day: today, today, onChange: () => {} },
  render: function Calendar(args) {
    const [day, setDay] = useState(args.day);
    return <WeekNavigator {...args} day={day} onChange={setDay} />;
  },
});

export const ViradaDeAno = meta.story({
  name: "FEV-04 navega entre semanas e volta para hoje",
  play: async ({ canvas }) => {
    const week = within(canvas.getByRole("group", { name: "Dias da semana" }));
    const first = week.getByRole("button", { name: /30 de dezembro de 2024/ });
    const current = week.getByRole("button", { name: /1 de janeiro de 2025/ });
    await expect(first).toBeVisible();
    await expect(current).toHaveAttribute("aria-current", "date");
    await expect(current).toHaveAttribute("aria-pressed", "true");
    await expect(week.getAllByRole("button")).toHaveLength(7);
    await userEvent.click(first);
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: "Próxima semana" }),
    );
    await expect(canvas.getByLabelText("Dia da agenda")).toHaveValue(
      "2025-01-06",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Semana anterior" }),
    );
    await expect(canvas.getByLabelText("Dia da agenda")).toHaveValue(
      "2024-12-30",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Hoje" }));
    await expect(
      week.getByRole("button", { name: /1 de janeiro de 2025/ }),
    ).toHaveAttribute("aria-pressed", "true");
  },
});

export const DataDireta = meta.story({
  name: "FEV-04 data direta e navegação de teclado",
  globals: { theme: "dark", viewport: { value: "celular", isRotated: false } },
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText("Dia da agenda");
    await userEvent.clear(input);
    await expect(input).toHaveValue(today);
    await fireEvent.change(input, { target: { value: "2024-02-29" } });
    await expect(input).toHaveValue("2024-02-29");
    const sunday = canvas.getByRole("button", { name: /3 de março de 2024/ });
    sunday.focus();
    await userEvent.keyboard("{Enter}");
    await expect(sunday).toHaveAttribute("aria-pressed", "true");
    await expect(input).toHaveValue("2024-03-03");
  },
});
