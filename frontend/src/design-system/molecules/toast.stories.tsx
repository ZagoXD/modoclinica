import { expect, fn, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Toast } from "./toast";

const meta = preview.meta({
  title: "Moléculas/Toast",
  component: Toast,
  args: { children: "Consulta remarcada.", onDone: fn() },
  // Encurta a permanência para conferir a saída sem esperar segundos.
  beforeEach: () => {
    const root = document.documentElement.style;
    root.setProperty("--toast-life", "200ms");
    return () => root.removeProperty("--toast-life");
  },
});

export const SaiSozinho = meta.story({
  name: "Aviso de conclusão aparece no canto e avisa quando sai",
  play: async ({ args, canvasElement }) => {
    const aviso = within(document.body).getByRole("status");
    await expect(aviso).toHaveTextContent("Consulta remarcada.");
    await expect(aviso).toHaveClass("toast");
    // Fica no <body>, fora do conteúdo da story.
    await expect(canvasElement).not.toContainElement(aviso);
    await expect(aviso.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    // A entrada termina antes, sem encerrar o aviso.
    await expect(args.onDone).not.toHaveBeenCalled();
    await waitFor(() => expect(args.onDone).toHaveBeenCalledOnce(), {
      timeout: 3000,
    });
  },
});

export const SemRetorno = meta.story({
  name: "Aviso sem retorno de saída não falha ao terminar",
  args: { onDone: undefined, children: "Paciente salvo." },
  play: async () => {
    const aviso = within(document.body).getByRole("status");
    await expect(aviso).toHaveTextContent("Paciente salvo.");
    aviso.dispatchEvent(
      new AnimationEvent("animationend", {
        animationName: "toast-out",
        bubbles: true,
      }),
    );
    await expect(aviso).toBeInTheDocument();
  },
});
