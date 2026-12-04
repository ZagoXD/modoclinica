import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Badge, StatusBadge } from "./badge";

const meta = preview.meta({ title: "Átomos/Badge" });

const estados = [
  "scheduled",
  "confirmed",
  "completed",
  "absent",
  "cancelled",
  "draft",
  "active",
  "grace",
  "suspended",
  "inactive",
];

export const Estados = meta.story({
  name: "CP-09 selo de estado usa ponto e palavra",
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {estados.map((status) => (
        <StatusBadge key={status} status={status} />
      ))}
      <StatusBadge status="pending-review" />
      <Badge tone="new">Novo</Badge>
      <Badge>Neutro</Badge>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Agendada")).toHaveClass("badge-info");
    await expect(canvas.getByText("Confirmada")).toHaveClass("badge-success");
    await expect(canvas.getByText("Falta")).toHaveClass("badge-warning");
    await expect(canvas.getByText("Cancelada")).toHaveClass("badge-danger");
    await expect(canvas.getByText("Rascunho")).toHaveClass("badge-draft");
    await expect(canvas.getByText("pending-review")).toHaveClass(
      "badge-neutral",
    );
    await expect(canvas.getByText("Novo")).toHaveClass("badge-new");
    await expect(canvas.getByText("Neutro")).toHaveClass("badge-neutral");
    for (const badge of canvas.getAllByText(/./, { selector: ".badge" }))
      await expect(badge.querySelector(".dot")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
  },
});

export const TextoLongo = meta.story({
  name: "CP-09 selo com texto longo quebra sem cortar",
  render: () => (
    <div style={{ width: 160 }} data-testid="area">
      <Badge tone="warning">Aguardando confirmação do responsável legal</Badge>
    </div>
  ),
  play: async ({ canvas }) => {
    const area = canvas.getByTestId("area");
    await expect(area.scrollWidth).toBeLessThanOrEqual(area.clientWidth);
  },
});
