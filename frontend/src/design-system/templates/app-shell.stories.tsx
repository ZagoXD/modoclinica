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
