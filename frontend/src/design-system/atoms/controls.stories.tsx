import { expect, fn, userEvent, within } from "storybook/test";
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

export const TextoEmailESenha = meta.story({
  name: "Input vazio, texto preenchido, e-mail e senha mascarada",
  render: () => (
    <div className="form-grid">
      <label>
        Nome vazio <Input placeholder="Digite o nome" />
      </label>
      <label>
        Nome preenchido <Input defaultValue="Paciente QA" />
      </label>
      <label>
        E-mail <Input type="email" defaultValue="contato@example.test" />
      </label>
      <label>
        Senha <Input type="password" defaultValue="Exemplo-local-2026!" />
      </label>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Nome vazio")).toHaveValue("");
    await expect(canvas.getByLabelText("Nome preenchido")).toHaveValue(
      "Paciente QA",
    );
    await expect(canvas.getByLabelText("E-mail")).toBeValid();
    await expect(canvas.getByLabelText("Senha")).toHaveAttribute(
      "type",
      "password",
    );
  },
});

export const TiposNativos = meta.story({
  name: "Telefone, número, data, hora e data com hora",
  render: () => (
    <div className="form-grid">
      <label>
        Telefone <Input type="tel" defaultValue="11999990000" />
      </label>
      <label>
        Duração <Input type="number" min={5} max={120} defaultValue={30} />
      </label>
      <label>
        Data <Input type="date" defaultValue="2099-03-10" />
      </label>
      <label>
        Hora <Input type="time" defaultValue="09:30" />
      </label>
      <label>
        Início <Input type="datetime-local" defaultValue="2099-03-10T09:30" />
      </label>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Telefone")).toHaveAttribute(
      "type",
      "tel",
    );
    await expect(canvas.getByLabelText("Duração")).toHaveValue(30);
    await expect(canvas.getByLabelText("Data")).toHaveValue("2099-03-10");
    await expect(canvas.getByLabelText("Hora")).toHaveValue("09:30");
    await expect(canvas.getByLabelText("Início")).toHaveValue(
      "2099-03-10T09:30",
    );
  },
});

export const EdicaoBloqueada = meta.story({
  name: "Campo somente leitura, área de texto desabilitada e escolhas bloqueadas",
  render: () => (
    <div className="form-grid">
      <label>
        Identificador <Input readOnly defaultValue="Paciente QA" />
      </label>
      <label>
        Observação{" "}
        <Textarea
          readOnly
          defaultValue={"Retorno autorizado.\nPreferência pela manhã."}
        />
      </label>
      <label>
        Nota bloqueada <Textarea disabled />
      </label>
      <label>
        Unidade inativa{" "}
        <Select disabled>
          <option>Centro</option>
        </Select>
      </label>
      <Checkbox label="Consentimento bloqueado" defaultChecked disabled />
      <fieldset disabled>
        <legend>Modalidade bloqueada</legend>
        <Radio name="bloqueado" label="Convênio" />
      </fieldset>
    </div>
  ),
  play: async ({ canvas }) => {
    const identifier = canvas.getByLabelText("Identificador");
    await userEvent.type(identifier, "alteração");
    await expect(identifier).toHaveValue("Paciente QA");
    await expect(canvas.getByLabelText("Observação")).toHaveValue(
      "Retorno autorizado.\nPreferência pela manhã.",
    );
    await expect(canvas.getByLabelText("Nota bloqueada")).toBeDisabled();
    await expect(canvas.getByLabelText("Unidade inativa")).toBeDisabled();
    await expect(canvas.getByRole("checkbox")).toBeDisabled();
    await expect(canvas.getByRole("radio")).toBeDisabled();
  },
});

export const SelecaoMultipla = meta.story({
  name: "Seleção múltipla vazia, múltiplas opções e opção indisponível",
  render: () => (
    <label>
      Especialidades
      <Select multiple placeholder="Selecione">
        <option value="geral">Clínica geral</option>
        <option value="ortodontia">Ortodontia</option>
        <option value="inativa" disabled>
          Especialidade inativa
        </option>
      </Select>
    </label>
  ),
  play: async ({ canvas }) => {
    const select = canvas.getByRole("listbox", { name: "Especialidades" });
    await expect(select).toHaveValue([]);
    await userEvent.selectOptions(select, "geral");
    await expect(select).toHaveValue(["geral"]);
    await userEvent.selectOptions(select, ["ortodontia", "inativa"]);
    await expect(select).toHaveValue(["geral", "ortodontia"]);
    await expect(
      within(select).queryByRole("option", { name: "Selecione" }),
    ).toBeNull();
    await userEvent.deselectOptions(select, ["geral", "ortodontia"]);
    await expect(select).toHaveValue([]);
  },
});

const confirmar = fn();

export const EscolhasObrigatorias = meta.story({
  name: "Escolhas obrigatórias vazias, opção bloqueada e envio após selecionar",
  beforeEach: () => {
    confirmar.mockClear();
  },
  render: () => (
    <form
      aria-label="Preferências"
      onSubmit={(event) => {
        event.preventDefault();
        confirmar();
      }}
    >
      <Checkbox label="Confirmo as preferências" required />
      <fieldset>
        <legend>Forma de atendimento</legend>
        <Radio
          name="atendimento"
          value="particular"
          label="Particular"
          required
        />
        <Radio
          name="atendimento"
          value="indisponivel"
          label="Convênio indisponível"
          disabled
        />
        <Radio name="atendimento" value="convenio" label="Outro convênio" />
      </fieldset>
      <button type="submit">Salvar preferências</button>
    </form>
  ),
  play: async ({ canvas }) => {
    const consent = canvas.getByRole("checkbox", {
      name: "Confirmo as preferências",
    });
    const first = canvas.getByRole("radio", { name: "Particular" });
    const submit = canvas.getByRole("button", { name: "Salvar preferências" });
    await expect(consent).toBeInvalid();
    await expect(first).not.toBeChecked();
    await userEvent.click(submit);
    await expect(confirmar).not.toHaveBeenCalled();
    await userEvent.click(consent);
    await userEvent.click(first);
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      canvas.getByRole("radio", { name: "Outro convênio" }),
    ).toBeChecked();
    await userEvent.click(submit);
    await expect(confirmar).toHaveBeenCalledOnce();
  },
});
