import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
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
    await waitFor(() => expect(fechar).toHaveFocus());
    await userEvent.tab({ shift: true });
    await expect(confirmar).toHaveFocus();
    await userEvent.tab();
    await expect(fechar).toHaveFocus();
    await userEvent.tab();
    await expect(
      within(dialogo).getByRole("textbox", { name: "Motivo" }),
    ).toHaveFocus();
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
