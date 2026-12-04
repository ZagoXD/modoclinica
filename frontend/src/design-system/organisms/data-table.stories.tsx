import { expect, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button, StatusBadge } from "../atoms";
import { type Column, DataTable } from "./data-table";

type Consulta = {
  id: string;
  paciente: string;
  hora: string;
  status: string;
  valor: string;
};

const colunas: Column<Consulta>[] = [
  { key: "hora", header: "Hora", cell: (row) => row.hora },
  { key: "paciente", header: "Paciente", cell: (row) => row.paciente },
  {
    key: "status",
    header: "Situação",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  { key: "valor", header: "Valor", cell: (row) => row.valor, align: "end" },
];

const linhas: Consulta[] = Array.from({ length: 24 }, (_, index) => ({
  id: String(index),
  paciente:
    index === 0
      ? "Paciente Sintético com Nome Composto Bastante Comprido da Silva"
      : `Paciente ${index + 1}`,
  hora: `${String(8 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
  status: ["scheduled", "confirmed", "completed", "absent"][index % 4],
  valor: "R$ 150,00",
}));

const meta = preview.meta({
  title: "Organismos/DataTable",
  component: DataTable<Consulta>,
  args: {
    caption: "Consultas do dia",
    columns: colunas,
    rows: linhas,
    rowKey: (row: Consulta) => row.id,
  },
});

export const Dados = meta.story({
  name: "CP-14 tabela tem legenda, cabeçalhos e região rolável focável",
  play: async ({ canvas }) => {
    const tabela = canvas.getByRole("table", { name: "Consultas do dia" });
    await expect(tabela).not.toHaveAttribute("aria-busy");
    await expect(canvas.getAllByRole("columnheader")).toHaveLength(4);
    await expect(canvas.getAllByRole("row")).toHaveLength(25);
    await expect(
      canvas.getByRole("columnheader", { name: "Valor" }),
    ).toHaveClass("r");
    const regiao = canvas.getByRole("region", { name: "Consultas do dia" });
    await expect(regiao.scrollHeight).toBeGreaterThan(regiao.clientHeight);
    await userEvent.tab();
    await expect(regiao).toHaveFocus();
    const cabecalho = canvas.getByRole("columnheader", { name: "Hora" });
    regiao.scrollTop = 300;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await expect(Math.round(cabecalho.getBoundingClientRect().top)).toBe(
      Math.round(regiao.getBoundingClientRect().top),
    );
  },
});

export const Carregando = meta.story({
  name: "CP-14 tabela carregando marca ocupação e mostra o esqueleto",
  args: { loading: true, rows: undefined, hideCaption: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("table", { name: "Consultas do dia" }),
    ).toHaveAttribute("aria-busy", "true");
    await expect(
      canvas.getByRole("status", { name: "Carregando…" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Consultas do dia")).toHaveClass("sr-only");
  },
});

export const Erro = meta.story({
  name: "CP-14 tabela com erro anuncia a falha",
  args: { error: new Error("Não foi possível carregar a agenda.") },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a agenda.",
    );
    await expect(canvas.getAllByRole("row")).toHaveLength(2);
  },
});

export const Vazia = meta.story({
  name: "CP-14 tabela vazia orienta a próxima ação",
  args: {
    rows: [],
    empty: "Nenhuma consulta hoje.",
    emptyAction: <Button>Agendar consulta</Button>,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Nenhuma consulta hoje."),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Agendar consulta" }),
    ).toBeInTheDocument();
  },
});

export const SemLinhas = meta.story({
  name: "CP-14 tabela sem dados usa a mensagem padrão",
  args: { rows: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nenhum registro.")).toBeInTheDocument();
  },
});

export const Estreita = meta.story({
  name: "CP-14 tabela larga rola dentro da região sem alargar a página",
  render: (args) => (
    <div style={{ width: 300 }} data-testid="area">
      <DataTable {...args} />
    </div>
  ),
  play: async ({ canvas }) => {
    const area = canvas.getByTestId("area");
    await expect(area.scrollWidth).toBeLessThanOrEqual(area.clientWidth);
    const regiao = canvas.getByRole("region");
    await expect(regiao.scrollWidth).toBeGreaterThan(regiao.clientWidth);
  },
});
