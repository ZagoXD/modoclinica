import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { AppShell } from "./app-shell";

const meta = preview.meta({ title: "Templates/Painel", component: AppShell });
const args = {
  links: [
    { href: "#resumo", label: "Visão geral" },
    { href: "#agenda", label: "Agenda" },
  ],
  current: "#resumo",
  account: <p>Recepção</p>,
  children: <h1>Visão geral</h1>,
};

async function setTestViewport(width: number) {
  if ("__vitest_browser_runner__" in window) {
    const { page } = await import("vitest/browser");
    await page.viewport(width, 900);
  }
}

export const Desktop = meta.story({
  name: "CP-17 navegação e página atual",
  args,
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvas }) => {
    await setTestViewport(1440);
    const navigation = canvas.getByRole("navigation", { name: "Painel" });
    await expect(
      navigation.querySelector('[aria-current="page"]'),
    ).toHaveTextContent("Visão geral");
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Visão geral",
    );
  },
});

export const Celular = meta.story({
  name: "CP-17 menu móvel com fechamento e retorno de foco",
  args,
  globals: { viewport: { value: "celular", isRotated: false } },
  play: async ({ canvas }) => {
    await setTestViewport(360);
    const menu = canvas.getByRole("button", { name: "Menu do painel" });
    menu.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        canvas.getByRole("dialog", { name: "Menu do painel" }),
      ).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(menu).toHaveFocus());
    await userEvent.click(menu);
    await userEvent.click(canvas.getByRole("link", { name: "Agenda" }));
    await waitFor(() =>
      expect(canvas.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  },
});

export const BarraCompleta = meta.story({
  name: "CP-17 barra superior com clínica, busca, ferramentas e ícones",
  args: {
    ...args,
    links: [
      { href: "#resumo", label: "Visão geral", icon: "painel" },
      { href: "#agenda", label: "Agenda", icon: "agenda" },
      { href: "#conta", label: "Conta" },
    ],
    clinic: "Clínica Sorriso Sintético",
    search: (
      <input type="search" aria-label="Buscar paciente" placeholder="Buscar" />
    ),
    tools: <button type="button">Notificações</button>,
  },
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvas, canvasElement }) => {
    await setTestViewport(1440);
    const barra = canvas.getByRole("banner");
    await expect(barra).toHaveTextContent("Clínica Sorriso Sintético");
    await expect(
      canvas.getByRole("searchbox", { name: "Buscar paciente" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Notificações" }),
    ).toBeVisible();
    // A marca leva ao painel; os ícones das áreas são decorativos.
    await expect(
      canvas.getAllByRole("link", { name: "Modo Clínica" })[0],
    ).toHaveAttribute("href", "/painel");
    const lateral = canvasElement.querySelector(
      ".app-shell-sidebar nav",
    ) as HTMLElement;
    const [visao, agenda, conta] = lateral.querySelectorAll("a");
    await expect(visao).toHaveAttribute("aria-current", "page");
    await expect(visao.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await expect(agenda.querySelector("svg")).not.toBeNull();
    await expect(conta.querySelector("svg")).toBeNull();
    await expect(conta).toHaveTextContent("Conta");
  },
});
