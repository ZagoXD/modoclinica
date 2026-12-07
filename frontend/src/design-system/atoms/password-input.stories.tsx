import { expect, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { PasswordInput } from "./password-input";

const meta = preview.meta({
  title: "Átomos/PasswordInput",
  component: PasswordInput,
  render: (args) => (
    <label>
      Senha
      <PasswordInput {...args} />
    </label>
  ),
});

export const MostrarEOcultar = meta.story({
  name: "Senha mascarada alterna entre mostrar e ocultar sem perder o texto",
  args: { name: "password", autoComplete: "current-password" },
  play: async ({ canvas }) => {
    const senha = canvas.getByLabelText("Senha");
    const alternar = canvas.getByRole("button", { name: "Mostrar senha" });
    await expect(senha).toHaveAttribute("type", "password");
    await expect(senha).toHaveAttribute("name", "password");
    await expect(alternar).toHaveAttribute("type", "button");
    await expect(alternar).toHaveAttribute("aria-pressed", "false");
    await expect(alternar).toHaveAttribute("title", "Mostrar senha");
    await userEvent.type(senha, "Sintetica#2025");
    await userEvent.click(alternar);
    await expect(senha).toHaveAttribute("type", "text");
    await expect(senha).toHaveValue("Sintetica#2025");
    await expect(alternar).toHaveAttribute("aria-pressed", "true");
    await expect(alternar).toHaveAttribute("title", "Ocultar senha");
    // Teclado: o botão recebe foco depois do campo e volta a mascarar.
    senha.focus();
    await userEvent.tab();
    await expect(alternar).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(senha).toHaveAttribute("type", "password");
    await expect(alternar).toHaveAttribute("aria-pressed", "false");
  },
});

export const Invalida = meta.story({
  name: "Senha inválida e desabilitada repassam os atributos ao campo",
  args: { invalid: true, disabled: true, defaultValue: "curta" },
  play: async ({ canvas }) => {
    const senha = canvas.getByLabelText("Senha");
    await expect(senha).toHaveAttribute("aria-invalid", "true");
    await expect(senha).toBeDisabled();
    await expect(senha).toHaveValue("curta");
  },
});
