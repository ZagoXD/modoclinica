import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Avatar } from "./avatar";
import { BrandMark } from "./icon";

const meta = preview.meta({ title: "Átomos/Identidade" });

export const Iniciais = meta.story({
  name: "Avatar mostra até duas iniciais e fica fora da árvore acessível",
  render: () => (
    <ul aria-label="Equipe">
      <li>
        <Avatar name="ana  beatriz souza" /> Ana Beatriz Souza
      </li>
      <li>
        <Avatar name=" Paulo " size="sm" /> Paulo
      </li>
    </ul>
  ),
  play: async ({ canvas }) => {
    const [ana, paulo] = canvas.getAllByRole("listitem");
    const grande = ana.querySelector(".avatar");
    const pequeno = paulo.querySelector(".avatar");
    // Espaços repetidos não geram iniciais vazias, e a terceira palavra fica de fora.
    await expect(grande).toHaveTextContent(/^AB$/);
    await expect(grande).toHaveClass("avatar", "avatar-md");
    await expect(grande).toHaveAttribute("aria-hidden", "true");
    await expect(pequeno).toHaveTextContent(/^P$/);
    await expect(pequeno).toHaveClass("avatar-sm");
    // O nome acessível vem só do texto ao lado.
    await expect(ana).toHaveTextContent("Ana Beatriz Souza");
  },
});

export const Assinatura = meta.story({
  name: "Assinatura com símbolo decorativo e nome legível",
  render: () => (
    <p>
      <BrandMark />
      <BrandMark className="brand-on-dark" />
    </p>
  ),
  play: async ({ canvas }) => {
    const [padrao, escura] = canvas.getAllByText("Modo Clínica");
    await expect(padrao.parentElement).toHaveClass("brand-mark");
    await expect(escura.parentElement).toHaveClass(
      "brand-mark",
      "brand-on-dark",
    );
    for (const nome of [padrao, escura]) {
      const simbolo = nome.parentElement?.querySelector(".brand-symbol");
      await expect(simbolo).toHaveAttribute("aria-hidden", "true");
      await expect(simbolo?.querySelector("svg")).toHaveAttribute(
        "focusable",
        "false",
      );
    }
    await expect(canvas.queryByRole("img")).toBeNull();
  },
});
