import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { SitePresentation } from "./site-presentation";

const meta = preview.meta({
  title: "Módulos/Site da Clínica/Apresentação",
  component: SitePresentation,
});

export const SiteComContato = meta.story({
  args: {
    content: {
      layout: "clareza",
      name: "Clínica Demo",
      intro: "Atendimento familiar",
      phone: "+551140002001",
      address: "Rua da Clínica, 100",
      services: "<strong>Avaliação</strong>",
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Clínica Demo",
    );
    await expect(canvas.getByText("<strong>Avaliação</strong>")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Falar com a clínica" }),
    ).toHaveAttribute("href", "tel:+551140002001");
  },
});

export const SiteSemContato = meta.story({
  args: {
    content: {
      layout: "essencial",
      name: "Clínica Demo",
      intro: "Atendimento familiar",
      phone: null,
      address: null,
      services: null,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(canvas.queryByRole("heading", { level: 2 })).toBeNull();
    await expect(canvas.queryByRole("link")).toBeNull();
  },
});

export const SecoesOcultas = meta.story({
  args: {
    content: {
      name: "Clínica Demo",
      layout: "essencial",
      intro: "Apresentação oculta",
      services: "Avaliação",
      address: "Rua da Clínica",
      phone: "+551140002001",
      hiddenSections: ["intro", "phone", "services", "address"],
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Clínica Demo" }),
    ).toBeVisible();
    await expect(canvas.queryByText("Apresentação oculta")).toBeNull();
    await expect(canvas.queryByRole("heading", { level: 2 })).toBeNull();
    await expect(canvas.queryByRole("link")).toBeNull();
  },
});
