import { expect, fn, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { themeCookie } from "./theme";
import { ThemeToggle } from "./theme-toggle";

const root = document.documentElement;
const cookie = () =>
  document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(themeCookie + "="))
    ?.split("=")[1];

const transicao = fn((update: () => void) => {
  update();
  return {} as ViewTransition;
});

const meta = preview.meta({
  title: "Moléculas/ThemeToggle",
  component: ThemeToggle,
  // O tema inicial vem do global da story; ao sair, devolve o tema e apaga o cookie.
  // A transição de página real derruba a conexão do navegador de testes, então
  // a story a substitui por uma que aplica a troca na hora e registra a chamada.
  beforeEach: () => {
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: transicao,
    });
    transicao.mockClear();
    return () => {
      document.cookie = themeCookie + "=; path=/; max-age=0";
      delete root.dataset.theme;
      delete (document as { startViewTransition?: unknown })
        .startViewTransition;
    };
  },
});

export const Alterna = meta.story({
  name: "Seletor de tema alterna claro e escuro e guarda a escolha",
  args: { className: "extra" },
  play: async ({ canvas }) => {
    const botao = canvas.getByRole("button", { name: "Tema escuro" });
    await expect(botao).toHaveClass("btn", "theme-toggle", "extra");
    // Sem escolha salva, o estado inicial segue a preferência do sistema.
    const sistemaEscuro = matchMedia("(prefers-color-scheme: dark)").matches;
    await expect(botao).toHaveAttribute("aria-pressed", String(sistemaEscuro));
    await userEvent.click(botao);
    const primeiro = sistemaEscuro ? "light" : "dark";
    // Sem movimento reduzido, a troca passa pela transição de página.
    await expect(transicao).toHaveBeenCalledOnce();
    await waitFor(() => expect(root.dataset.theme).toBe(primeiro));
    await expect(cookie()).toBe(primeiro);
    await expect(botao).toHaveAttribute(
      "aria-pressed",
      String(primeiro === "dark"),
    );
    await userEvent.click(botao);
    const segundo = primeiro === "dark" ? "light" : "dark";
    await waitFor(() => expect(root.dataset.theme).toBe(segundo));
    await expect(cookie()).toBe(segundo);
    await expect(botao).toHaveAttribute(
      "title",
      segundo === "dark" ? "Usar tema claro" : "Usar tema escuro",
    );
  },
});

export const SemTransicao = meta.story({
  name: "Sem transição de página o tema troca na hora",
  globals: { theme: "dark" },
  beforeEach: () => {
    // Navegadores sem View Transitions.
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: undefined,
    });
  },
  play: async ({ canvas }) => {
    const botao = canvas.getByRole("button", { name: "Tema escuro" });
    await expect(botao).toHaveAttribute("aria-pressed", "true");
    await expect(botao).toHaveAttribute("title", "Usar tema claro");
    await userEvent.click(botao);
    await expect(root.dataset.theme).toBe("light");
    await expect(botao).toHaveAttribute("aria-pressed", "false");
    await expect(cookie()).toBe("light");
    await expect(transicao).not.toHaveBeenCalled();
  },
});

export const Sincronizados = meta.story({
  name: "Seletores na mesma tela ficam sincronizados",
  globals: { theme: "light" },
  render: () => (
    <div style={{ display: "flex", gap: 8 }}>
      <ThemeToggle />
      <ThemeToggle />
    </div>
  ),
  play: async ({ canvas }) => {
    const [barra, gaveta] = canvas.getAllByRole("button", {
      name: "Tema escuro",
    });
    await expect(gaveta).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(barra);
    await waitFor(() => expect(gaveta).toHaveAttribute("aria-pressed", "true"));
    await expect(barra).toHaveAttribute("aria-pressed", "true");
    await expect(root.dataset.theme).toBe("dark");
  },
});

// Preferência do sistema simulada: o navegador de testes não troca o esquema de cores.
const sistema: { mudar: (escuro: boolean) => void } = { mudar: () => {} };

export const SegueOSistema = meta.story({
  name: "Sem escolha salva, segue o sistema e acompanha a mudança dele",
  beforeEach: () => {
    const original = window.matchMedia;
    let escuro = true;
    const ouvintes = new Set<() => void>();
    window.matchMedia = ((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" && escuro,
      media: query,
      addEventListener: (_tipo: string, ouvinte: () => void) =>
        ouvintes.add(ouvinte),
      removeEventListener: (_tipo: string, ouvinte: () => void) =>
        ouvintes.delete(ouvinte),
    })) as unknown as typeof window.matchMedia;
    sistema.mudar = (valor) => {
      escuro = valor;
      ouvintes.forEach((ouvinte) => ouvinte());
    };
    return () => {
      window.matchMedia = original;
    };
  },
  play: async ({ canvas }) => {
    const botao = canvas.getByRole("button", { name: "Tema escuro" });
    await expect(root.dataset.theme).toBeUndefined();
    await expect(botao).toHaveAttribute("aria-pressed", "true");
    await expect(botao).toHaveAttribute("title", "Usar tema claro");
    sistema.mudar(false);
    await waitFor(() => expect(botao).toHaveAttribute("aria-pressed", "false"));
    await expect(botao).toHaveAttribute("title", "Usar tema escuro");
    // A escolha passa a valer sobre o sistema.
    await userEvent.click(botao);
    await waitFor(() => expect(root.dataset.theme).toBe("dark"));
    sistema.mudar(false);
    await expect(botao).toHaveAttribute("aria-pressed", "true");
  },
});
