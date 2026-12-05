import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Input, Select } from "../atoms";
import { Field } from "./field";

const meta = preview.meta({ title: "Moléculas/Field" });

export const Ajuda = meta.story({
  name: "CP-10 rótulo e ajuda ficam ligados ao controle",
  render: () => (
    <Field label="E-mail" hint="Usado para lembretes de consulta." required>
      {(control) => <Input {...control} type="email" />}
    </Field>
  ),
  play: async ({ canvas }) => {
    const campo = canvas.getByLabelText("E-mail");
    await expect(campo).toBeRequired();
    await expect(campo).toHaveAccessibleDescription(
      "Usado para lembretes de consulta.",
    );
    await expect(campo).not.toHaveAttribute("aria-invalid");
    await expect(
      canvas.getByText("E-mail").querySelector(".req"),
    ).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(canvas.getByText("E-mail"));
    await expect(campo).toHaveFocus();
  },
});

export const Erro = meta.story({
  name: "CP-10 erro descreve o controle e o marca como inválido",
  render: () => (
    <Field label="CPF" hint="Somente números." error="Informe os 11 dígitos.">
      {(control) => <Input {...control} defaultValue="123" />}
    </Field>
  ),
  play: async ({ canvas }) => {
    const campo = canvas.getByLabelText("CPF");
    await expect(campo).toHaveAttribute("aria-invalid", "true");
    await expect(campo).toHaveAccessibleDescription(
      "Somente números. Informe os 11 dígitos.",
    );
  },
});

export const ErroSemAjuda = meta.story({
  name: "CP-10 erro sem ajuda e campo opcional",
  render: () => (
    <div style={{ display: "grid", gap: 12 }}>
      <Field label="Dentista" error="Escolha um dentista.">
        {(control) => (
          <Select {...control} placeholder="Selecione">
            <option value="a">Dra. Sintética</option>
          </Select>
        )}
      </Field>
      <Field label="Apelido" optional>
        {(control) => <Input {...control} />}
      </Field>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Dentista")).toHaveAccessibleDescription(
      "Escolha um dentista.",
    );
    const apelido = canvas.getByRole("textbox", { name: /Apelido/ });
    await expect(apelido).not.toHaveAttribute("aria-describedby");
    await expect(apelido).not.toBeRequired();
    await expect(canvas.getByText("(opcional)")).toBeInTheDocument();
  },
});

function ValidarContato({ onValid }: { onValid: () => void }) {
  const [error, setError] = useState("Informe um e-mail válido.");
  return (
    <form
      aria-label="Contato"
      onSubmit={(event) => {
        event.preventDefault();
        onValid();
      }}
    >
      <Field
        label="E-mail de contato"
        required
        hint="Use seu endereço cadastrado."
        error={error}
      >
        {(control) => (
          <Input
            {...control}
            type="email"
            defaultValue="inválido"
            onChange={(event) =>
              setError(
                event.currentTarget.validity.valid
                  ? ""
                  : "Informe um e-mail válido.",
              )
            }
          />
        )}
      </Field>
      <button type="submit">Continuar</button>
    </form>
  );
}

const onValid = fn();

export const CorrigirCampoInvalido = meta.story({
  name: "Validação de e-mail, mensagem vinculada e correção",
  beforeEach: () => {
    onValid.mockClear();
  },
  render: () => <ValidarContato onValid={onValid} />,
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox", { name: "E-mail de contato" });
    const submit = canvas.getByRole("button", { name: "Continuar" });
    await expect(field).toHaveAccessibleDescription(
      "Use seu endereço cadastrado. Informe um e-mail válido.",
    );
    await expect(field).toBeInvalid();
    await expect(field).toHaveStyle({
      borderColor: getComputedStyle(document.documentElement)
        .getPropertyValue("--danger")
        .trim(),
    });
    await userEvent.click(submit);
    await expect(onValid).not.toHaveBeenCalled();
    await userEvent.clear(field);
    await expect(field).toBeInvalid();
    await userEvent.type(field, "contato@example.test");
    await expect(field).toBeValid();
    await expect(field).toHaveAccessibleDescription(
      "Use seu endereço cadastrado.",
    );
    await userEvent.click(submit);
    await expect(onValid).toHaveBeenCalledOnce();
  },
});
