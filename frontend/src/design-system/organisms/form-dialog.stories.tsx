import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
import preview from "../../../.storybook/preview";
import { Button, Input } from "../atoms";
import { FormDialog } from "./form-dialog";

function Cadastro({
  onClose,
  steps,
}: {
  onClose: () => void;
  steps?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Adicionar paciente</Button>
      <FormDialog
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Adicionar paciente"
        description="Os dados ficam visíveis só para a equipe da clínica."
        steps={steps}
      >
        <form aria-label="Novo paciente">
          <label>
            Nome
            <Input name="name" />
          </label>
        </form>
      </FormDialog>
    </>
  );
}

const meta = preview.meta({
  title: "Organismos/FormDialog",
  args: { onClose: fn() },
  render: (args) => <Cadastro onClose={args.onClose} />,
});

export const AbreLimpo = meta.story({
  name: "CP-15 cadastro em modal abre limpo e confirma o descarte",
  play: async ({ args, canvas }) => {
    const corpo = within(document.body);
    await expect(corpo.queryByRole("form")).toBeNull();
    const abrir = canvas.getByRole("button", { name: "Adicionar paciente" });
    await userEvent.click(abrir);
    const dialogo = corpo.getByRole("dialog", {
      name: "Adicionar paciente",
    }) as HTMLDialogElement;
    await expect(dialogo).toHaveClass("modal", "modal-form");
    await expect(dialogo).not.toHaveClass("modal-steps");
    await expect(dialogo).toHaveAccessibleDescription(
      "Os dados ficam visíveis só para a equipe da clínica.",
    );
    const nome = within(dialogo).getByRole("textbox", { name: "Nome" });
    await waitFor(() => expect(nome).toHaveFocus());
    await userEvent.type(nome, "Paciente Sintético");
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Fechar" }),
    );
    const pergunta = await corpo.findByRole("alertdialog", {
      name: "Sair sem salvar?",
    });
    await userEvent.click(
      within(pergunta).getByRole("button", { name: "Sair sem salvar" }),
    );
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledOnce();
    // O formulário só existe com o modal aberto: a nova abertura começa vazia.
    await expect(corpo.queryByRole("form")).toBeNull();
    await waitFor(() => expect(abrir).toHaveFocus());
    await userEvent.click(abrir);
    await expect(
      within(dialogo).getByRole("textbox", { name: "Nome" }),
    ).toHaveValue("");
  },
});

export const Etapas = meta.story({
  name: "CP-15 cadastro em etapas solta o rodapé e fecha sem alterações",
  render: (args) => <Cadastro onClose={args.onClose} steps />,
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    );
    const dialogo = within(document.body).getByRole("dialog", {
      name: "Adicionar paciente",
    }) as HTMLDialogElement;
    await expect(dialogo).toHaveClass("modal-form", "modal-steps");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialogo.open).toBe(false));
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
});
