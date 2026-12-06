import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "../atoms";
import { Alert } from "./alert";
import { Skeleton, SkeletonPage, SkeletonText } from "./skeleton";

const meta = preview.meta({ title: "Moléculas/Alert" });

export const Tons = meta.story({
  name: "CP-11 tons anunciam erro como alerta e o resto como status",
  render: () => (
    <div style={{ display: "grid", gap: 8 }}>
      <Alert>Agenda sincronizada.</Alert>
      <Alert tone="success" title="Consulta confirmada">
        O lembrete foi enviado ao paciente.
      </Alert>
      <Alert tone="warning" title="Período de carência" />
      <Alert
        tone="danger"
        actions={
          <Button size="sm" variant="secondary">
            Tentar de novo
          </Button>
        }
      >
        Não foi possível salvar.
      </Alert>
      <Alert tone="info" live={false}>
        Texto estático da página.
      </Alert>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Não foi possível salvar.",
    );
    await expect(canvas.getAllByRole("status")).toHaveLength(3);
    await expect(
      canvas.getByText("Texto estático da página.").closest(".alert"),
    ).not.toHaveAttribute("role");
    await expect(
      canvas.getByRole("button", { name: "Tentar de novo" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Período de carência").tagName).toBe(
      "STRONG",
    );
  },
});

export const Espera = meta.story({
  name: "CP-11 esqueleto anuncia o carregamento uma vez",
  render: () => (
    <div style={{ display: "grid", gap: 12 }}>
      <SkeletonText lines={4} />
      <SkeletonText lines={1} label="Carregando agenda…" />
      <Skeleton width="8rem" height="2rem" />
      <SkeletonPage heading cards={2} label="Carregando página…" />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando…" }).children,
    ).toHaveLength(4);
    await expect(
      canvas.getByRole("status", { name: "Carregando agenda…" }).children,
    ).toHaveLength(1);
    const bloco =
      canvasElement.querySelector<HTMLElement>(".sk[style*='8rem']");
    await expect(bloco).toHaveAttribute("aria-hidden", "true");
    await expect(bloco?.style.height).toBe("2rem");
    const pagina = canvas.getByRole("status", { name: "Carregando página…" });
    await expect(pagina.querySelectorAll(".sk-card")).toHaveLength(2);
    await expect(pagina.querySelector(".sk-page-head")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await expect(canvas.getAllByRole("status")).toHaveLength(3);
  },
});
