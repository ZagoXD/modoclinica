import { expect, fn, userEvent } from "storybook/test";
import { useState } from "react";
import preview from "../../../.storybook/preview";
import { Button } from "../atoms";
import { EmptyState } from "./empty-state";
import { Tabs } from "./tabs";

const meta = preview.meta({ title: "Moléculas/Vazio e abas" });

export const Vazio = meta.story({
  name: "CP-12 vazio orienta e oferece a próxima ação",
  render: () => (
    <div style={{ display: "grid", gap: 12 }}>
      <EmptyState
        title="Nenhum paciente cadastrado."
        action={<Button>Cadastrar paciente</Button>}
      >
        Cadastre o primeiro paciente para começar a agendar.
      </EmptyState>
      <EmptyState title="Nenhum registro." />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Cadastre o primeiro paciente para começar a agendar."),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Cadastrar paciente" }),
    ).toBeInTheDocument();
    await expect(
      canvas
        .getByText("Nenhum registro.")
        .parentElement?.querySelector(".empty-text"),
    ).toBeNull();
  },
});

const itens = [
  { id: "dados", label: "Dados", content: <p>Dados do paciente</p> },
  {
    id: "consultas",
    label: "Consultas",
    content: <p>Histórico de consultas</p>,
  },
  {
    id: "arquivo",
    label: "Arquivo",
    content: <p>Arquivados</p>,
    disabled: true,
  },
  { id: "termos", label: "Termos", content: <p>Termos assinados</p> },
];

export const Teclado = meta.story({
  name: "CP-12 abas seguem setas, Home e End e pulam a desabilitada",
  args: { onSelect: fn() },
  render: (args) => (
    <Tabs label="Ficha do paciente" items={itens} onSelect={args.onSelect} />
  ),
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("tablist", { name: "Ficha do paciente" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("tabpanel", { name: "Dados" }),
    ).toHaveTextContent("Dados do paciente");
    await userEvent.tab();
    await expect(canvas.getByRole("tab", { name: "Dados" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("tab", { name: "Consultas" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("tab", { name: "Termos" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("tab", { name: "Dados" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(canvas.getByRole("tab", { name: "Termos" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect(canvas.getByRole("tab", { name: "Dados" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    await expect(canvas.getByRole("tabpanel")).toHaveTextContent(
      "Termos assinados",
    );
    await userEvent.keyboard("a");
    await expect(canvas.getByRole("tab", { name: "Termos" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("tabpanel")).toHaveFocus();
    await expect(canvas.getByRole("tab", { name: "Dados" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    await expect(args.onSelect).toHaveBeenLastCalledWith("termos");
  },
});

function Controlada() {
  const [aba, setAba] = useState("consultas");
  return (
    <>
      <Tabs label="Relatórios" items={itens} selected={aba} onSelect={setAba} />
      <p>Aba atual: {aba}</p>
    </>
  );
}

export const Controle = meta.story({
  name: "CP-12 abas controladas e clique",
  render: () => <Controlada />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("tab", { name: "Consultas" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.click(canvas.getByRole("tab", { name: "Dados" }));
    await expect(canvas.getByText("Aba atual: dados")).toBeInTheDocument();
  },
});

export const Inicial = meta.story({
  name: "CP-12 aba inicial definida e sem itens habilitados",
  render: () => (
    <div>
      <Tabs label="Inicial" items={itens} defaultSelected="termos" />
      <Tabs
        label="Vazias"
        items={[
          { id: "x", label: "Só leitura", content: null, disabled: true },
        ]}
      />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("tab", { name: "Termos" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      canvas.getByRole("tab", { name: "Só leitura" }),
    ).toHaveAttribute("aria-selected", "false");
  },
});
