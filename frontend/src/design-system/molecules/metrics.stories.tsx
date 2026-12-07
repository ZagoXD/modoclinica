import { expect, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Metrics } from "./metrics";

const meta = preview.meta({
  title: "Moléculas/Metrics",
  component: Metrics,
  args: {
    label: "Resumo do dia",
    items: [
      { label: "Consultas hoje", value: 18 },
      { label: "Confirmadas", value: "12" },
      { label: "Faltas na semana", value: <strong>2</strong> },
    ],
  },
});

export const Indicadores = meta.story({
  name: "Indicadores mantêm rótulo e valor em pares legíveis",
  play: async ({ canvas }) => {
    const lista = canvas.getByLabelText("Resumo do dia");
    await expect(lista.tagName).toBe("DL");
    const blocos = lista.querySelectorAll(".kpi");
    await expect(blocos).toHaveLength(3);
    const pares = [...blocos].map((bloco) => [
      within(bloco as HTMLElement).getByRole("term").textContent,
      within(bloco as HTMLElement).getByRole("definition").textContent,
    ]);
    await expect(pares).toEqual([
      ["Consultas hoje", "18"],
      ["Confirmadas", "12"],
      ["Faltas na semana", "2"],
    ]);
    // A ordem alimenta a entrada escalonada.
    await expect((blocos[2] as HTMLElement).style.getPropertyValue("--i")).toBe(
      "2",
    );
  },
});

export const SemIndicadores = meta.story({
  name: "Sem indicadores a lista fica vazia",
  args: { items: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Resumo do dia")).toBeEmptyDOMElement();
  },
});
