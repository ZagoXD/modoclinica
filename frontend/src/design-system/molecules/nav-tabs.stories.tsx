import { expect, userEvent, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { NavTabs } from "./nav-tabs";

const meta = preview.meta({
  title: "Moléculas/NavTabs",
  component: NavTabs,
  args: {
    label: "Configurações",
    current: "/configuracoes/unidades/unit-centro",
    items: [
      {
        href: "/configuracoes/clinica",
        label: "Dados da clínica",
        description: "Nome, contato, fuso e regras da agenda",
        icon: "clinica",
      },
      {
        href: "/configuracoes/unidades",
        label: "Unidades",
        description: "Funcionamento, quem atende e exceções",
        icon: "local",
      },
      { href: "/configuracoes/site", label: "Site da clínica" },
    ],
  },
});

export const Subpagina = meta.story({
  name: "Aba de uma subpágina fica marcada como página atual",
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Configurações" });
    const links = within(nav).getAllByRole("link");
    await expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/configuracoes/clinica",
      "/configuracoes/unidades",
      "/configuracoes/site",
    ]);
    const unidades = within(nav).getByRole("link", { name: /^Unidades/ });
    await expect(unidades).toHaveAttribute("aria-current", "page");
    await expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    await expect(unidades).toHaveTextContent(
      "UnidadesFuncionamento, quem atende e exceções",
    );
    // Ícone decorativo e descrição aparecem só quando informados.
    await expect(unidades.querySelector(".nav-tabs-icon")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    const site = within(nav).getByRole("link", { name: "Site da clínica" });
    await expect(site.querySelector(".nav-tabs-icon")).toBeNull();
    await expect(site.querySelector("small")).toBeNull();
    await userEvent.tab();
    await expect(links[0]).toHaveFocus();
    await userEvent.tab();
    await expect(unidades).toHaveFocus();
  },
});

export const PaginaExata = meta.story({
  name: "Caminho idêntico marca a aba sem confundir prefixos parecidos",
  args: { current: "/configuracoes/site" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Site da clínica" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      canvas.getByRole("link", { name: /^Unidades/ }),
    ).not.toHaveAttribute("aria-current");
  },
});

export const PrefixoSemBarra = meta.story({
  name: "Caminho que só começa com o mesmo texto não marca a aba",
  args: { current: "/configuracoes/sitemap" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("navigation").querySelector("[aria-current]"),
    ).toBeNull();
  },
});
