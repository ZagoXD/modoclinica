import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Card } from "./card";

const meta = preview.meta({ title: "Organismos/Card", component: Card });

export const Padrao = meta.story({
  name: "CP-02 seção nomeada pelo título",
  args: {
    title: "Consultas de hoje",
    children: <p>Nenhuma consulta para hoje.</p>,
  },
  play: async ({ canvas }) => {
    const section = canvas.getByRole("region", { name: "Consultas de hoje" });
    await expect(section).toHaveTextContent("Nenhuma consulta para hoje.");
  },
});

export const TituloLongo = meta.story({
  name: "CP-02 título longo quebra sem rolagem",
  args: {
    title:
      "Configuração inicial da clínica com unidades, expediente, equipe e procedimentos",
    children: <p>Conteúdo da seção.</p>,
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { level: 2 })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
  },
});
