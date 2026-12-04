import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import { Icon } from "./icon";
import { IconButton } from "./icon-button";
import { Spinner } from "./spinner";

const meta = preview.meta({
  title: "Átomos/Button",
  component: Button,
  args: { children: "Salvar paciente", onClick: fn() },
});

export const Variantes = meta.story({
  name: "CP-07 variantes e tamanhos mantêm o nome acessível",
  render: (args) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <Button {...args}>Primário</Button>
      <Button {...args} variant="secondary">
        Secundário
      </Button>
      <Button {...args} variant="ghost">
        Discreto
      </Button>
      <Button {...args} variant="danger">
        Cancelar consulta
      </Button>
      <Button {...args} size="sm">
        Pequeno
      </Button>
      <Button {...args} size="lg">
        Grande
      </Button>
      <IconButton label="Adicionar paciente" onClick={args.onClick}>
        <Icon name="mais" />
      </IconButton>
      <IconButton
        label="Fechar aviso"
        size="sm"
        variant="secondary"
        className="extra"
      >
        <Icon name="fechar" />
      </IconButton>
      <span>
        <Spinner size="md" /> Aguarde
      </span>
    </div>
  ),
  play: async ({ canvas }) => {
    for (const name of [
      "Primário",
      "Secundário",
      "Discreto",
      "Cancelar consulta",
      "Pequeno",
      "Grande",
    ])
      await expect(canvas.getByRole("button", { name })).toHaveAttribute(
        "type",
        "button",
      );
    await expect(
      canvas.getByRole("button", { name: "Cancelar consulta" }),
    ).toHaveClass("btn-danger");
    await expect(canvas.getByRole("button", { name: "Pequeno" })).toHaveClass(
      "btn-sm",
    );
    const icone = canvas.getByRole("button", { name: "Adicionar paciente" });
    await expect(icone).toHaveAttribute("title", "Adicionar paciente");
    await expect(icone).toHaveClass("btn-icon");
    await expect(
      canvas.getByRole("button", { name: "Fechar aviso" }),
    ).toHaveClass("btn-icon", "extra", "btn-sm");
  },
});

export const Teclado = meta.story({
  name: "CP-07 teclado aciona o botão com Enter e Espaço",
  play: async ({ args, canvas }) => {
    await userEvent.tab();
    const botao = canvas.getByRole("button", { name: "Salvar paciente" });
    await expect(botao).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    await expect(args.onClick).toHaveBeenCalledTimes(2);
  },
});

export const Envio = meta.story({
  name: "CP-07 envio bloqueia o botão e mostra o progresso",
  args: { loading: true, loadingLabel: "Salvando…", type: "submit" },
  play: async ({ args, canvas }) => {
    const botao = canvas.getByRole("button", { name: "Salvando…" });
    await expect(botao).toBeDisabled();
    await expect(botao).toHaveAttribute("aria-busy", "true");
    await expect(botao).toHaveAttribute("type", "submit");
    await userEvent.click(botao);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
});

export const EnvioSemTexto = meta.story({
  name: "CP-07 envio sem texto próprio mantém o rótulo",
  args: { loading: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Salvar paciente" }),
    ).toBeDisabled();
  },
});

export const Desabilitado = meta.story({
  name: "CP-07 botão desabilitado não recebe foco nem clique",
  args: { disabled: true },
  play: async ({ args, canvas }) => {
    const botao = canvas.getByRole("button", { name: "Salvar paciente" });
    await expect(botao).toBeDisabled();
    await expect(botao).not.toHaveAttribute("aria-busy");
    await userEvent.tab();
    await expect(botao).not.toHaveFocus();
    await expect(args.onClick).not.toHaveBeenCalled();
  },
});

export const TextoLongo = meta.story({
  name: "CP-07 texto longo quebra dentro do botão",
  args: {
    children:
      "Confirmar o agendamento da consulta de retorno com a dentista responsável pela avaliação",
  },
  render: (args) => (
    <div style={{ width: 240 }}>
      <Button {...args} />
    </div>
  ),
  play: async ({ canvas }) => {
    const botao = canvas.getByRole("button");
    await expect(botao.scrollWidth).toBeLessThanOrEqual(botao.clientWidth);
    await expect(botao.getBoundingClientRect().width).toBeLessThanOrEqual(240);
  },
});
