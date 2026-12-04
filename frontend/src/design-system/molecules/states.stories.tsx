import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Fault } from "./fault";
import { Items } from "./items";
import { Wait } from "./wait";

const meta = preview.meta({ title: "Moléculas/Estados" });

export const Carregando = meta.story({
  name: "CP-01 carregamento anuncia o estado",
  render: () => <Wait />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Carregando…");
  },
});

export const CarregandoComTexto = meta.story({
  name: "CP-01 carregamento com texto próprio",
  render: () => <Wait>Buscando horários…</Wait>,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Buscando horários…",
    );
  },
});

export const Erro = meta.story({
  name: "CP-01 erro é anunciado como alerta",
  render: () => (
    <Fault error={new Error("Não foi possível carregar a agenda.")} />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a agenda.",
    );
  },
});

export const SemErro = meta.story({
  name: "CP-01 sem erro não renderiza alerta",
  render: () => <Fault />,
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

const pacientes = ["Paciente Sintético A", "Paciente Sintético B"];

export const Lista = meta.story({
  name: "CP-01 lista com registros",
  render: () => (
    <Items items={pacientes}>
      {(rows) => (
        <ul>
          {rows.map((row) => (
            <li key={row}>{row}</li>
          ))}
        </ul>
      )}
    </Items>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
  },
});

export const Vazia = meta.story({
  name: "CP-01 lista vazia mostra a mensagem",
  render: () => (
    <Items items={[]} empty="Nenhum paciente cadastrado.">
      {() => <ul />}
    </Items>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nenhum paciente cadastrado.")).toBeVisible();
  },
});

export const VaziaPadrao = meta.story({
  name: "CP-01 lista vazia usa a mensagem padrão",
  render: () => <Items items={[]}>{() => <ul />}</Items>,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nenhum registro.")).toBeVisible();
  },
});

export const SemDados = meta.story({
  name: "CP-01 lista ainda sem dados não renderiza",
  render: () => (
    <div data-testid="vazio">
      <Items items={undefined}>{() => <ul />}</Items>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("vazio")).toBeEmptyDOMElement();
  },
});
