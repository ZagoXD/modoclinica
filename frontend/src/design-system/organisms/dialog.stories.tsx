import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
import { flushSync } from "react-dom";
import preview from "../../../.storybook/preview";
import { Button, Input } from "../atoms";
import { Dialog } from "./dialog";

function Exemplo({
  onClose,
  description = true,
}: {
  onClose: () => void;
  description?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => {
    onClose();
    setOpen(false);
  };
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Cancelar consulta
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Cancelar a consulta?"
        description={
          description ? "O paciente será avisado por e-mail." : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Manter
            </Button>
            <Button variant="danger" onClick={close}>
              Cancelar consulta
            </Button>
          </>
        }
      >
        <label>
          Motivo
          <Input />
        </label>
      </Dialog>
    </>
  );
}

const meta = preview.meta({
  title: "Organismos/Dialog",
  args: { onClose: fn() },
  render: (args) => <Exemplo onClose={args.onClose} />,
});

export const Foco = meta.story({
  name: "CP-15 diálogo prende o foco e o devolve ao fechar",
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Cancelar consulta" });
    await userEvent.click(abrir);
    const dialogo = within(document.body).getByRole("dialog", {
      name: "Cancelar a consulta?",
    });
    await expect((dialogo as HTMLDialogElement).open).toBe(true);
    await expect(dialogo).toHaveAccessibleDescription(
      "O paciente será avisado por e-mail.",
    );
    const fechar = within(dialogo).getByRole("button", { name: "Fechar" });
    const confirmar = within(dialogo).getByRole("button", {
      name: "Cancelar consulta",
    });
    // O foco entra no primeiro campo, e não no botão Fechar.
    const motivo = within(dialogo).getByRole("textbox", { name: "Motivo" });
    await waitFor(() => expect(motivo).toHaveFocus());
    await userEvent.tab({ shift: true });
    await expect(fechar).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(confirmar).toHaveFocus();
    await userEvent.tab();
    await expect(fechar).toHaveFocus();
    await userEvent.tab();
    await expect(motivo).toHaveFocus();
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Manter" }),
    );
    await waitFor(() =>
      expect((dialogo as HTMLDialogElement).open).toBe(false),
    );
    await expect(abrir).toHaveFocus();
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
});

export const Escape = meta.story({
  name: "CP-15 Esc e o botão Fechar encerram o diálogo",
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Cancelar consulta" });
    await userEvent.click(abrir);
    const dialogo = within(document.body).getByRole("dialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect((dialogo as HTMLDialogElement).open).toBe(false),
    );
    await expect(abrir).toHaveFocus();
    await userEvent.click(abrir);
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Fechar" }),
    );
    await waitFor(() =>
      expect((dialogo as HTMLDialogElement).open).toBe(false),
    );
    await expect(args.onClose).toHaveBeenCalledTimes(2);
  },
});

export const Cancelamento = meta.story({
  name: "CP-15 pedido de fechamento do sistema passa pelo estado",
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Cancelar consulta" }),
    );
    const dialogo = within(document.body).getByRole(
      "dialog",
    ) as HTMLDialogElement;
    const evento = new Event("cancel", { cancelable: true });
    dialogo.dispatchEvent(evento);
    await expect(evento.defaultPrevented).toBe(true);
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
});

export const FormularioNativo = meta.story({
  name: "CP-15 fechamento nativo por formulário avisa o estado",
  render: (args) => {
    function Nativo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Ver aviso</Button>
          <Dialog
            open={open}
            onClose={() => {
              args.onClose();
              setOpen(false);
            }}
            title="Aviso"
          >
            <form method="dialog">
              <Button type="submit">Entendi</Button>
            </form>
          </Dialog>
        </>
      );
    }
    return <Nativo />;
  },
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Ver aviso" });
    await userEvent.click(abrir);
    const dialogo = within(document.body).getByRole("dialog", {
      name: "Aviso",
    }) as HTMLDialogElement;
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Entendi" }),
    );
    await waitFor(() => {
      expect(dialogo.open).toBe(false);
      expect(args.onClose).toHaveBeenCalledTimes(1);
      expect(abrir).toHaveFocus();
    });
  },
});

export const SemDescricao = meta.story({
  name: "CP-15 diálogo sem descrição nem rodapé",
  render: (args) => {
    function Simples() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog
          open={open}
          onClose={() => {
            args.onClose();
            setOpen(false);
          }}
          title="Aviso"
        />
      );
    }
    return <Simples />;
  },
  play: async ({ args }) => {
    const dialogo = await within(document.body).findByRole("dialog", {
      name: "Aviso",
    });
    await expect(dialogo).not.toHaveAttribute("aria-describedby");
    await expect(dialogo.querySelector(".modal-foot")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect((dialogo as HTMLDialogElement).open).toBe(false),
    );
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
});

function Protegido({
  onClose,
  className,
}: {
  onClose: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Remarcar consulta</Button>
      <Dialog
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Remarcar consulta"
        className={className}
        guard
      >
        <label>
          Motivo
          <Input />
        </label>
      </Dialog>
    </>
  );
}

export const AlteracoesNaoSalvas = meta.story({
  name: "CP-15 alterações não salvas pedem confirmação antes de fechar",
  render: (args) => <Protegido onClose={args.onClose} />,
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Remarcar consulta" });
    await userEvent.click(abrir);
    const corpo = within(document.body);
    const dialogo = corpo.getByRole("dialog", {
      name: "Remarcar consulta",
    }) as HTMLDialogElement;
    const motivo = within(dialogo).getByRole("textbox", { name: "Motivo" });
    await waitFor(() => expect(motivo).toHaveFocus());
    await userEvent.type(motivo, "Paciente pediu outro horário");

    // Esc com dados preenchidos pergunta antes de descartar.
    await userEvent.keyboard("{Escape}");
    const pergunta = await corpo.findByRole("alertdialog", {
      name: "Sair sem salvar?",
    });
    await expect(pergunta).toHaveAccessibleDescription(
      "O que você preencheu neste formulário será descartado.",
    );
    const continuar = within(pergunta).getByRole("button", {
      name: "Continuar editando",
    });
    // O evento close chega numa tarefa depois do fechamento; a story espera por ele
    // antes da próxima ação, como faria alguém clicando.
    const fechamento = () =>
      new Promise((resolve) =>
        pergunta.addEventListener("close", resolve, { once: true }),
      );
    await waitFor(() => expect(continuar).toHaveFocus());

    // Esc na pergunta fecha só a pergunta. O teclado simulado não dispara o
    // cancelamento nativo do <dialog>, então a story envia o próprio evento.
    await userEvent.keyboard("{Escape}");
    await expect((pergunta as HTMLDialogElement).open).toBe(true);
    const cancelar = new Event("cancel", { cancelable: true });
    let fechou = fechamento();
    pergunta.dispatchEvent(cancelar);
    await expect(cancelar.defaultPrevented).toBe(true);
    await fechou;
    await expect((pergunta as HTMLDialogElement).open).toBe(false);
    await expect(dialogo.open).toBe(true);
    await expect(motivo).toHaveValue("Paciente pediu outro horário");

    // Fechar e continuar editando mantém o que foi preenchido.
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Fechar" }),
    );
    await waitFor(() =>
      expect((pergunta as HTMLDialogElement).open).toBe(true),
    );
    fechou = fechamento();
    await userEvent.click(continuar);
    await fechou;
    await expect((pergunta as HTMLDialogElement).open).toBe(false);
    await expect(dialogo.open).toBe(true);
    await expect(motivo).toHaveValue("Paciente pediu outro horário");
    await expect(args.onClose).not.toHaveBeenCalled();

    // Um clique que começa no conteúdo e termina fora não fecha.
    await userEvent.pointer([
      { keys: "[MouseLeft>]", target: motivo },
      { keys: "[/MouseLeft]", target: dialogo },
    ]);
    await expect((pergunta as HTMLDialogElement).open).toBe(false);

    // Clique no fundo pergunta de novo; sair descarta e devolve o foco.
    await userEvent.click(dialogo);
    await waitFor(() =>
      expect((pergunta as HTMLDialogElement).open).toBe(true),
    );
    await userEvent.click(
      within(pergunta).getByRole("button", { name: "Sair sem salvar" }),
    );
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledOnce();
    await waitFor(() => expect(abrir).toHaveFocus());
  },
});

export const SemAlteracoes = meta.story({
  name: "CP-15 sem alterações o diálogo protegido fecha direto",
  render: (args) => <Protegido onClose={args.onClose} className="modal-form" />,
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Remarcar consulta" });
    await userEvent.click(abrir);
    const corpo = within(document.body);
    const dialogo = corpo.getByRole("dialog", {
      name: "Remarcar consulta",
    }) as HTMLDialogElement;
    await expect(dialogo).toHaveClass("modal", "modal-form");
    // Eventos vindos da própria pergunta não contam como alteração.
    dialogo
      .querySelector(".modal-confirm button")
      ?.dispatchEvent(new Event("input", { bubbles: true }));
    await userEvent.click(dialogo);
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(corpo.queryByRole("alertdialog")).toBeNull();
    await expect(args.onClose).toHaveBeenCalledOnce();
    // O foco volta a quem abriu quando o evento close do diálogo chega.
    await waitFor(() => expect(abrir).toHaveFocus());
    await userEvent.click(abrir);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledTimes(2);
  },
});

export const ReaberturaImediata = meta.story({
  name: "CP-15 reabrir logo após fechar mantém o diálogo aberto",
  play: async ({ args, canvas }) => {
    const abrir = canvas.getByRole("button", { name: "Cancelar consulta" });
    await userEvent.click(abrir);
    const dialogo = within(document.body).getByRole("dialog", {
      name: "Cancelar a consulta?",
    }) as HTMLDialogElement;
    await waitFor(() => expect(dialogo.open).toBe(true));
    const avisoDeFechamento = new Promise<void>((resolve) =>
      dialogo.addEventListener("close", () => resolve(), { once: true }),
    );
    // Fechar e reabrir na mesma tarefa, como ao salvar e abrir outro cadastro:
    // o evento close do primeiro fechamento só chega depois da reabertura.
    const manter = within(dialogo).getByRole("button", { name: "Manter" });
    flushSync(() => manter.click());
    const fechouAntes = dialogo.open;
    flushSync(() => abrir.click());
    await expect(fechouAntes).toBe(false);
    await expect(dialogo.open).toBe(true);
    await avisoDeFechamento;
    await expect(dialogo.open).toBe(true);
    // O título aparece quando termina a animação de abertura.
    await waitFor(() =>
      expect(
        within(dialogo).getByRole("heading", { name: "Cancelar a consulta?" }),
      ).toBeVisible(),
    );
    await expect(dialogo.open).toBe(true);
    await expect(args.onClose).toHaveBeenCalledOnce();
    // A nova abertura continua fechando normalmente.
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Fechar" }),
    );
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(abrir).toHaveFocus());
  },
});
