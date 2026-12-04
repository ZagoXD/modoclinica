import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { PublicShell } from "./public-shell";

const meta = preview.meta({
  title: "Templates/PublicShell",
  component: PublicShell,
  parameters: { layout: "fullscreen" },
});

export const Padrao = meta.story({
  name: "CP-02 moldura pública com navegação e rodapé",
  args: { children: <h1>Termos do piloto</h1> },
  play: async ({ canvas }) => {
    const site = canvas.getByRole("navigation", { name: "Site" });
    await expect(site).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Acessar" })).toHaveAttribute(
      "href",
      "/login",
    );
    await expect(canvas.getByRole("main")).toHaveAttribute("id", "conteudo");
    await expect(
      canvas.getByRole("link", { name: "Privacidade" }),
    ).toHaveAttribute("href", "/privacidade");
  },
});
