import { expect, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Radio } from "./radio";
import { Select } from "./select";
import { Textarea } from "./textarea";

const meta = preview.meta({ title: "Átomos/Controles" });

export const Padrao = meta.story({
  name: "CP-08 controles nativos com rótulo e valor",
  render: () => (
    <div style={{ display: "grid", gap: 12, maxWidth: 420 }}>
      <label>
        Nome
        <Input defaultValue="Paciente Sintético" />
      </label>
      <label>
        Observações
        <Textarea defaultValue="Retorno em 30 dias." />
      </label>
      <label>
        Unidade
        <Select placeholder="Selecione" defaultValue="">
          <option value="centro">Unidade Centro</option>
        </Select>
      </label>
      <label>
        Procedimentos
        <Select multiple defaultValue={["limpeza"]} placeholder="Ignorado">
          <option value="limpeza">Limpeza</option>
          <option value="avaliacao">Avaliação</option>
        </Select>
      </label>
      <label>
        Sala
        <Select defaultValue="1">
          <option value="1">Sala 1</option>
        </Select>
      </label>
      <Checkbox label="Enviar lembrete" defaultChecked />
      <fieldset>
        <legend>Modalidade</legend>
        <Radio
          name="modalidade"
          value="particular"
          label="Particular"
          defaultChecked
        />
        <Radio name="modalidade" value="convenio" label="Convênio" />
      </fieldset>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Nome")).toHaveValue(
      "Paciente Sintético",
    );
    await expect(canvas.getByLabelText("Nome")).not.toHaveAttribute(
      "aria-invalid",
    );
    await expect(canvas.getByLabelText("Observações")).toHaveAttribute(
      "rows",
      "3",
    );
    await expect(canvas.getByLabelText("Unidade")).toHaveValue("");
    await expect(
      canvas.getByRole("option", { name: "Selecione" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("option", { name: "Ignorado" })).toBeNull();
    await expect(canvas.getByLabelText("Procedimentos")).toHaveValue([
      "limpeza",
    ]);
    await expect(canvas.getByLabelText("Sala")).toHaveValue("1");
    await expect(
      canvas.getByRole("checkbox", { name: "Enviar lembrete" }),
    ).toBeChecked();
    await expect(
      canvas.getByRole("radio", { name: "Particular" }),
    ).toBeChecked();
  },
});

export const Teclado = meta.story({
  name: "CP-08 teclado marca caixa e muda a opção com as setas",
  render: () => (
    <div>
      <Checkbox label="Enviar lembrete" />
      <fieldset>
        <legend>Modalidade</legend>
        <Radio
          name="modalidade-teclado"
          value="particular"
          label="Particular"
          defaultChecked
        />
        <Radio name="modalidade-teclado" value="convenio" label="Convênio" />
      </fieldset>
    </div>
  ),
  play: async ({ canvas }) => {
    await userEvent.tab();
    const lembrete = canvas.getByRole("checkbox", { name: "Enviar lembrete" });
    await expect(lembrete).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(lembrete).toBeChecked();
    await userEvent.tab();
    await expect(
      canvas.getByRole("radio", { name: "Particular" }),
    ).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("radio", { name: "Convênio" })).toBeChecked();
  },
});

export const Erro = meta.story({
  name: "CP-08 erro marca o controle como inválido",
  render: () => (
    <div style={{ display: "grid", gap: 12, maxWidth: 420 }}>
      <label>
        CPF
        <Input invalid defaultValue="000" />
      </label>
      <label>
        Motivo
        <Textarea invalid />
      </label>
      <label>
        Dentista
        <Select invalid placeholder="Selecione">
          <option value="a">Dra. Sintética</option>
        </Select>
      </label>
    </div>
  ),
  play: async ({ canvas }) => {
    for (const name of ["CPF", "Motivo", "Dentista"])
      await expect(canvas.getByLabelText(name)).toHaveAttribute(
        "aria-invalid",
        "true",
      );
  },
});

export const Desabilitado = meta.story({
  name: "CP-08 controles desabilitados ficam fora do foco",
  render: () => (
    <div style={{ display: "grid", gap: 12, maxWidth: 420 }}>
      <label>
        Nome
        <Input disabled defaultValue="Paciente Sintético" />
      </label>
      <Checkbox label="Enviar lembrete" disabled />
      <Radio name="modalidade-off" label="Particular" disabled />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Nome")).toBeDisabled();
    await expect(canvas.getByRole("checkbox")).toBeDisabled();
    await userEvent.tab();
    await expect(document.body).toHaveFocus();
  },
});

export const TextoLongo = meta.story({
  name: "CP-08 rótulos e opções longos não alargam o layout",
  render: () => (
    <div style={{ display: "grid", gap: 12, width: 300 }} data-testid="area">
      <label>
        Endereço completo de cobrança da clínica para o envio das notas fiscais
        <Input defaultValue="Rua Sintética de Teste com Nome Bastante Comprido, 1000, Bloco B" />
      </label>
      <label>
        Procedimento
        <Select defaultValue="x">
          <option value="x">
            Restauração em resina composta com acabamento e polimento em duas
            faces
          </option>
        </Select>
      </label>
      <Checkbox label="Autorizo o envio de lembretes de consulta por e-mail e por mensagem ao telefone cadastrado" />
    </div>
  ),
  play: async ({ canvas }) => {
    const area = canvas.getByTestId("area");
    await expect(area.scrollWidth).toBeLessThanOrEqual(area.clientWidth);
  },
});
