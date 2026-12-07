import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { ActionForm } from "./action-form";
import type { Field } from "./fields";

const unidades = [
  { value: "unit-centro", label: "Unidade Centro" },
  { value: "unit-norte", label: "Unidade Norte" },
];

const todosOsCampos: Field[] = [
  {
    name: "name",
    label: "Nome",
    required: true,
    initial: "Paciente Sintético",
  },
  { name: "email", label: "E-mail", type: "email", initial: null },
  {
    name: "price",
    label: "Preço",
    type: "number",
    min: 0,
    max: 5000,
    step: "any",
    initial: 150,
  },
  {
    name: "notes",
    label: "Observações",
    type: "textarea",
    initial: "Retorno em 30 dias.",
  },
  { name: "active", label: "Ativo", type: "checkbox", initial: true },
  { name: "unit", label: "Unidade", options: unidades, initial: "unit-norte" },
  {
    name: "units",
    label: "Unidades atendidas",
    options: unidades,
    multiple: true,
    initial: ["unit-centro"],
  },
  {
    name: "rooms",
    label: "Salas",
    options: unidades,
    multiple: true,
    initial: "unit-centro",
  },
  { name: "dentist", label: "Dentista", options: unidades },
  { name: "accepted", label: "Aceite", type: "checkbox" },
  { name: "secret", label: "Senha provisória", type: "password" },
  {
    name: "patient",
    label: "Paciente",
    type: "combobox",
    onSearch: fn(),
    empty: "Nenhum paciente encontrado.",
    hint: "Busque pelo nome ou telefone.",
  },
];

const nome: Field[] = [{ name: "name", label: "Nome", required: true }];

const meta = preview.meta({
  title: "Formulários/ActionForm",
  component: ActionForm,
  args: {
    title: "Cadastro sintético",
    fields: nome,
    onSubmit: fn(async () => {}),
  },
});

export const CampoObrigatorio = meta.story({
  name: "Campo obrigatório vazio não chama o envio e aceita correção",
  args: { onSubmit: fn(async () => {}), successMessage: "Cadastro conferido." },
  play: async ({ args, canvas }) => {
    const name = canvas.getByLabelText("Nome");
    const submit = canvas.getByRole("button", { name: "Salvar" });
    await userEvent.click(submit);
    await expect(name).toBeInvalid();
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.type(name, "Paciente QA");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Cadastro conferido.",
    );
    await expect(args.onSubmit).toHaveBeenCalledOnce();
  },
});

export const FalhaSimuladaComNovaTentativa = meta.story({
  name: "Erro de envio simulado preserva os valores e permite nova tentativa",
  args: { onSubmit: fn(async () => {}) },
  beforeEach: ({ args }) => {
    const submit = args.onSubmit as ReturnType<typeof fn>;
    submit.mockRejectedValueOnce(
      new Error("Agenda indisponível por alguns instantes."),
    );
  },
  play: async ({ args, canvas }) => {
    const name = canvas.getByLabelText("Nome");
    const submit = canvas.getByRole("button", { name: "Salvar" });
    await userEvent.type(name, "Paciente que aguarda retorno");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Agenda indisponível por alguns instantes.",
    );
    await expect(name).toHaveValue("Paciente que aguarda retorno");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(args.onSubmit).toHaveBeenCalledTimes(2);
  },
});

export const TodosOsCampos = meta.story({
  name: "CP-03 rotula e preenche cada tipo de campo",
  args: { fields: todosOsCampos },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("form", { name: "Cadastro sintético" }),
    ).toBeVisible();
    await expect(canvas.getByLabelText("Nome")).toHaveValue(
      "Paciente Sintético",
    );
    await expect(canvas.getByLabelText("Nome")).toBeRequired();
    await expect(canvas.getByLabelText("E-mail")).toHaveValue("");
    await expect(canvas.getByLabelText("E-mail")).toHaveAttribute(
      "type",
      "email",
    );
    await expect(canvas.getByLabelText("Preço")).toHaveValue(150);
    await expect(canvas.getByLabelText("Preço")).toHaveAttribute("step", "any");
    await expect(canvas.getByLabelText("Observações")).toHaveValue(
      "Retorno em 30 dias.",
    );
    await expect(canvas.getByLabelText("Ativo")).toBeChecked();
    await expect(canvas.getByLabelText("Aceite")).not.toBeChecked();
    // Escolha única vira campo com busca: mostra o nome e envia o identificador.
    const unidade = canvas.getByRole("combobox", { name: "Unidade" });
    await expect(unidade).toHaveValue("Unidade Norte");
    const dentista = canvas.getByRole("combobox", { name: "Dentista" });
    await expect(dentista).toHaveValue("");
    await expect(canvas.getAllByPlaceholderText("Selecione")).toEqual([
      unidade,
      dentista,
    ]);
    await expect(canvas.getByLabelText("Unidades atendidas")).toHaveValue([
      "unit-centro",
    ]);
    await expect(canvas.getByLabelText("Salas")).toHaveValue([]);
    // Seleção múltipla continua nativa e sem opção vazia.
    await expect(
      canvas.queryAllByRole("option", { name: "Selecione" }),
    ).toHaveLength(0);
    const senha = canvas.getByLabelText("Senha provisória");
    await expect(senha).toHaveAttribute("type", "password");
    await expect(
      canvas.getByRole("button", { name: "Mostrar senha" }),
    ).toHaveAttribute("aria-pressed", "false");
    const paciente = canvas.getByRole("combobox", { name: "Paciente" });
    await expect(paciente).toHaveAttribute("placeholder", "Digite para buscar");
    await expect(paciente).toHaveAccessibleDescription(
      "Busque pelo nome ou telefone.",
    );
    await userEvent.click(paciente);
    await expect(paciente).toHaveAttribute("aria-expanded", "true");
    // A lista entra com animação curta.
    await waitFor(() =>
      expect(canvas.getByText("Nenhum paciente encontrado.")).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dentista);
    // As seleções múltiplas também têm opções com o mesmo nome; usa a lista do campo.
    const opcoes = document.getElementById(
      dentista.getAttribute("aria-controls") as string,
    ) as HTMLElement;
    await userEvent.click(
      within(opcoes).getByRole("option", { name: "Unidade Centro" }),
    );
    await expect(dentista).toHaveValue("Unidade Centro");
    await userEvent.type(senha, "Provisoria#2025");
    const dados = new FormData(
      canvas.getByRole("form", {
        name: "Cadastro sintético",
      }) as HTMLFormElement,
    );
    await expect(dados.get("unit")).toBe("unit-norte");
    await expect(dados.get("dentist")).toBe("unit-centro");
    await expect(dados.get("secret")).toBe("Provisoria#2025");
    await expect(dados.get("patient")).toBe("");
    await expect(canvas.getByRole("button", { name: "Salvar" })).toBeEnabled();
  },
});

export const EnvioConcluido = meta.story({
  name: "CP-03 envio concluído confirma e limpa o formulário",
  args: { reset: true, label: "Cadastrar" },
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Cadastrar" }));
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(args.onSubmit).toHaveBeenCalledOnce();
    const [data] = (args.onSubmit as ReturnType<typeof fn>).mock.calls[0] as [
      FormData,
    ];
    await expect(data.get("name")).toBe("Paciente Sintético");
    await expect(canvas.getByLabelText("Nome")).toHaveValue("");
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const EnvioMantemValores = meta.story({
  name: "CP-03 envio sem limpeza mantém os valores",
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await canvas.findByRole("status");
    await expect(canvas.getByLabelText("Nome")).toHaveValue(
      "Paciente Sintético",
    );
  },
});

export const ErroDaApi = meta.story({
  name: "CP-03 erro da API vira alerta e libera nova tentativa",
  args: {
    onSubmit: fn(async () => {
      throw new Error("Horário indisponível.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Horário indisponível.",
    );
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Salvar" })).toBeEnabled();
    await expect(canvas.getByLabelText("Nome")).toHaveValue(
      "Paciente Sintético",
    );
  },
});

export const FalhaDesconhecida = meta.story({
  name: "CP-03 falha sem mensagem usa o texto padrão",
  args: {
    onSubmit: fn(async () => {
      throw "falha sem Error";
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível concluir a operação.",
    );
  },
});

let liberar = () => {};
export const EnvioEmAndamento = meta.story({
  name: "CP-03 envio em andamento bloqueia campos e repetição",
  args: {
    onSubmit: fn(() => new Promise<void>((resolve) => (liberar = resolve))),
  },
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    const enviando = await canvas.findByRole("button", { name: "Enviando…" });
    await expect(enviando).toBeDisabled();
    await expect(canvas.getByLabelText("Nome")).toBeDisabled();
    await expect(canvas.getByRole("form")).toHaveAttribute("aria-busy", "true");
    await userEvent.click(enviando);
    await expect(args.onSubmit).toHaveBeenCalledOnce();
    liberar();
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Salvar" })).toBeEnabled(),
    );
    await expect(canvas.getByRole("form")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  },
});

export const Desabilitado = meta.story({
  name: "CP-03 formulário desabilitado não envia",
  args: {
    disabled: true,
    title: undefined,
    children: <p>Somente a administração altera estes dados.</p>,
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByText("Somente a administração altera estes dados."),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Salvar" })).toBeDisabled();
    await expect(canvas.getByLabelText("Nome")).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
});
