import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { AccessShell } from "./access-shell";
import { AccessStage } from "./access-stage";

const meta = preview.meta({
  title: "Templates/Acesso",
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "tablet", isRotated: false } },
});

// A partir de 960px o palco fica sticky ao lado do formulário, e o axe não
// reconhece o fundo de elementos sticky: acusa contraste do texto claro contra a
// página, embora o texto esteja sobre a ameixa do palco. As stories usam a
// largura de tablet, em que o palco é relativo e a verificação de contraste vale.
async function tablet() {
  if ("__vitest_browser_runner__" in window) {
    const { page } = await import("vitest/browser");
    await page.viewport(768, 900);
  }
}

// Espera a cena atual terminar de entrar antes da verificação de acessibilidade.
const cenaPronta = (palco: HTMLElement) =>
  Promise.all(
    (palco.querySelector('.stage-slide[data-active="true"]') as HTMLElement)
      .getAnimations({ subtree: true })
      .map((animation) => animation.finished),
  );

const cenaAtual = (palco: HTMLElement) =>
  palco
    .querySelector<HTMLElement>('.stage-slide[data-active="true"]')
    ?.getAttribute("aria-label");
const barra = (palco: HTMLElement) =>
  palco.querySelector(".stage-progress") as HTMLElement;
const fimDaBarra = (palco: HTMLElement, animationName: string) =>
  barra(palco).dispatchEvent(
    new AnimationEvent("animationend", { animationName, bubbles: true }),
  );

export const Moldura = meta.story({
  name: "CP-02 moldura de acesso com marca, tema, conteúdo e links legais",
  render: () => (
    <AccessShell>
      <h1>Entrar</h1>
      <p>Use o e-mail cadastrado pela clínica.</p>
    </AccessShell>
  ),
  play: async ({ canvas }) => {
    await tablet();
    const principal = canvas.getByRole("main");
    await expect(principal).toHaveAttribute("id", "conteudo");
    await expect(
      within(principal).getByRole("heading", { level: 1, name: "Entrar" }),
    ).toBeVisible();
    await expect(
      within(principal).getByRole("link", { name: "Modo Clínica" }),
    ).toHaveAttribute("href", "/");
    await expect(
      within(principal).getByRole("button", { name: "Tema escuro" }),
    ).toBeVisible();
    await expect(
      within(principal).getByRole("link", { name: "Privacidade" }),
    ).toHaveAttribute("href", "/privacidade");
    await expect(
      within(principal).getByRole("link", { name: "Termos do piloto" }),
    ).toHaveAttribute("href", "/termos");
    // O palco de marca fica fora do conteúdo principal.
    const palco = canvas.getByRole("region", {
      name: "Conheça o Modo Clínica",
    });
    await expect(principal).not.toContainElement(palco);
  },
});

export const Carrossel = meta.story({
  name: "Palco de marca troca de cena pelos controles e pela barra de progresso",
  render: () => <AccessStage />,
  play: async ({ canvas }) => {
    await tablet();
    const palco = canvas.getByRole("region", {
      name: "Conheça o Modo Clínica",
    });
    await expect(palco).toHaveAttribute("aria-roledescription", "carrossel");
    const cenas = within(palco).getAllByRole("group");
    await expect(cenas.map((cena) => cena.getAttribute("aria-label"))).toEqual([
      "1 de 3",
      "2 de 3",
      "3 de 3",
    ]);
    await expect(cenaAtual(palco)).toBe("1 de 3");
    // Só a cena atual fica acessível; as ilustrações são decorativas.
    await expect(cenas[1]).toHaveAttribute("inert");
    await expect(cenas[0]).not.toHaveAttribute("inert");
    await expect(palco.querySelector(".stage-scene")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await expect(
      within(cenas[0]).getByRole("heading", { level: 2 }),
    ).toHaveTextContent("A agenda do dia, sem papel.");

    const proxima = within(palco).getByRole("button", { name: "Próxima cena" });
    const anterior = within(palco).getByRole("button", {
      name: "Cena anterior",
    });
    await userEvent.click(proxima);
    await expect(cenaAtual(palco)).toBe("2 de 3");
    await expect(
      within(palco).getByRole("button", { name: "Mostrar cena 2 de 3" }),
    ).toHaveAttribute("aria-current", "true");
    await expect(
      within(palco).getByRole("button", { name: "Mostrar cena 1 de 3" }),
    ).not.toHaveAttribute("aria-current");
    await userEvent.click(anterior);
    await userEvent.click(anterior);
    await expect(cenaAtual(palco)).toBe("3 de 3");
    await userEvent.click(proxima);
    await expect(cenaAtual(palco)).toBe("1 de 3");
    await userEvent.click(
      within(palco).getByRole("button", { name: "Mostrar cena 3 de 3" }),
    );
    await expect(cenaAtual(palco)).toBe("3 de 3");

    // A barra da cena atual avança o carrossel ao terminar; outras animações não.
    fimDaBarra(palco, "reveal");
    await expect(cenaAtual(palco)).toBe("3 de 3");
    fimDaBarra(palco, "stage-progress");
    await waitFor(() => expect(cenaAtual(palco)).toBe("1 de 3"));
    await expect(
      within(palco).getByRole("button", { name: "Mostrar cena 1 de 3" }),
    ).toContainElement(barra(palco));
    await cenaPronta(palco);
  },
});

export const Pausa = meta.story({
  name: "Palco pausa com o foco do teclado e com a aba escondida",
  render: () => <AccessStage />,
  play: async ({ canvas }) => {
    await tablet();
    const palco = canvas.getByRole("region", {
      name: "Conheça o Modo Clínica",
    });
    await expect(barra(palco)).toHaveAttribute("data-paused", "false");
    // Foco pelo teclado pausa; sair do palco retoma.
    await userEvent.tab();
    await expect(
      within(palco).getByRole("button", { name: "Cena anterior" }),
    ).toHaveFocus();
    await expect(barra(palco)).toHaveAttribute("data-paused", "true");
    (document.activeElement as HTMLElement).blur();
    await waitFor(() =>
      expect(barra(palco)).toHaveAttribute("data-paused", "false"),
    );
    // Escolher uma cena reinicia a barra dela.
    await userEvent.click(
      within(palco).getByRole("button", { name: "Mostrar cena 2 de 3" }),
    );
    await expect(cenaAtual(palco)).toBe("2 de 3");
    (document.activeElement as HTMLElement).blur();
    await waitFor(() =>
      expect(barra(palco)).toHaveAttribute("data-paused", "false"),
    );

    // Aba escondida pausa; ao voltar, retoma.
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() =>
      expect(barra(palco)).toHaveAttribute("data-paused", "true"),
    );
    delete (document as { hidden?: boolean }).hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() =>
      expect(barra(palco)).toHaveAttribute("data-paused", "false"),
    );
    await cenaPronta(palco);
  },
});

export const Toque = meta.story({
  name: "Palco aceita deslizar no toque e ignora o mouse",
  render: () => <AccessStage />,
  play: async ({ canvas }) => {
    await tablet();
    const palco = canvas.getByRole("region", {
      name: "Conheça o Modo Clínica",
    });
    const deslizar = (
      de: [number, number],
      ate: [number, number],
      pointerType = "touch",
    ) => {
      fireEvent.pointerDown(palco, {
        pointerType,
        clientX: de[0],
        clientY: de[1],
      });
      fireEvent.pointerUp(palco, {
        pointerType,
        clientX: ate[0],
        clientY: ate[1],
      });
    };
    // Mouse não arrasta o carrossel.
    deslizar([300, 100], [100, 100], "mouse");
    await expect(cenaAtual(palco)).toBe("1 de 3");
    // Para a esquerda avança; para a direita volta.
    deslizar([300, 100], [200, 110]);
    await waitFor(() => expect(cenaAtual(palco)).toBe("2 de 3"));
    deslizar([100, 100], [220, 90]);
    await waitFor(() => expect(cenaAtual(palco)).toBe("1 de 3"));
    // Movimento curto ou mais vertical que horizontal não troca de cena.
    deslizar([300, 100], [270, 100]);
    deslizar([300, 100], [240, 200]);
    await expect(cenaAtual(palco)).toBe("1 de 3");
    // Toque cancelado pelo sistema não vira deslize.
    fireEvent.pointerDown(palco, {
      pointerType: "touch",
      clientX: 300,
      clientY: 100,
    });
    fireEvent.pointerCancel(palco);
    fireEvent.pointerUp(palco, {
      pointerType: "touch",
      clientX: 100,
      clientY: 100,
    });
    await expect(cenaAtual(palco)).toBe("1 de 3");
    await cenaPronta(palco);
  },
});
