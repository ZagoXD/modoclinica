import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { SkeletonCard, SkeletonPage } from "./skeleton";

const meta = preview.meta({ title: "Moléculas/Skeleton" });

export const Cartoes = meta.story({
  name: "CP-11 cartão de espera decorativo dentro de um único status",
  render: () => (
    <div role="status" aria-label="Carregando pacientes…">
      <SkeletonCard />
      <SkeletonCard lines={1} />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
    await expect(
      canvas.getByRole("status", { name: "Carregando pacientes…" }),
    ).toBeVisible();
    const [padrao, curto] = [...canvasElement.querySelectorAll(".sk-card")];
    for (const cartao of [padrao, curto]) {
      await expect(cartao).toHaveAttribute("aria-hidden", "true");
      await expect(cartao).toHaveClass("card");
    }
    // Título, descrição e três linhas; a última é mais curta.
    const linhas = padrao.querySelectorAll(".sk-stack .sk");
    await expect(linhas).toHaveLength(3);
    await expect((linhas[2] as HTMLElement).style.width).toBe("60%");
    await expect((linhas[0] as HTMLElement).style.width).toBe("100%");
    await expect(padrao.querySelectorAll(".sk")).toHaveLength(5);
    // Uma linha só ocupa a largura toda.
    const unica = curto.querySelectorAll(".sk-stack .sk");
    await expect(unica).toHaveLength(1);
    await expect((unica[0] as HTMLElement).style.width).toBe("100%");
  },
});

export const PaginaSemTitulo = meta.story({
  name: "CP-11 página em espera sem título mostra só os cartões",
  render: () => <SkeletonPage cards={1} />,
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando…" }),
    ).toBeVisible();
    await expect(canvasElement.querySelector(".sk-page-head")).toBeNull();
    const cartoes = canvasElement.querySelectorAll(".sk-card");
    await expect(cartoes).toHaveLength(1);
    // O primeiro cartão tem quatro linhas.
    await expect(cartoes[0].querySelectorAll(".sk-stack .sk")).toHaveLength(4);
  },
});
