import { expect, fireEvent, fn, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Input } from "@/design-system";
import { WeekEditor } from "./week-editor";

const meta = preview.meta({
  title: "Formulários/WeekEditor",
  component: WeekEditor,
  args: {
    label: "Expediente da dentista",
    submitLabel: "Salvar expediente",
    days: [
      { weekday: 1, opens: 480, closes: 1020 },
      { weekday: 3, opens: 540, closes: 1080 },
    ],
    onSubmit: fn(async () => {}),
  },
});

// Campos de horário são controlados: o valor muda como numa escolha no seletor nativo.
const hora = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });

export const SemanaSimples = meta.story({
  name: "Semana marca dias, repete o horário e envia só os dias marcados",
  args: {
    children: (
      <label>
        Observação interna
        <Input name="note" />
      </label>
    ),
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("form", { name: "Expediente da dentista" }),
    ).toBeVisible();
    await expect(canvas.getByLabelText("Observação interna")).toBeVisible();
    await expect(
      canvas.getByRole("checkbox", { name: "Segunda" }),
    ).toBeChecked();
    await expect(canvas.getByLabelText("Início na segunda")).toHaveValue(
      "08:00",
    );
    await expect(canvas.getByLabelText("Fim na segunda")).toHaveValue("17:00");
    await expect(canvas.getByLabelText("Início na quarta")).toHaveValue(
      "09:00",
    );
    // Sem pausas, a grade não mostra os campos de pausa.
    await expect(
      canvas.queryByLabelText("Início da pausa na segunda"),
    ).toBeNull();
    // Dia desmarcado mostra que está fechado e não tem horários.
    const terca = canvas.getByRole("group", { name: "Terça" });
    await expect(terca).toHaveTextContent("Fechado");
    await expect(terca).toHaveClass("is-off");
    await expect(canvas.queryByLabelText("Início na terça")).toBeNull();

    // Marcar um dia sem horário salvo começa das 08:00 às 18:00.
    await userEvent.click(canvas.getByRole("checkbox", { name: "Terça" }));
    await expect(canvas.getByLabelText("Início na terça")).toHaveValue("08:00");
    await expect(canvas.getByLabelText("Fim na terça")).toHaveValue("18:00");
    await expect(canvas.getByLabelText("Início na terça")).not.toHaveAttribute(
      "min",
    );

    // Repetir copia o primeiro dia marcado para os outros dias marcados.
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Repetir segunda nos outros dias marcados",
      }),
    );
    await expect(canvas.getByLabelText("Fim na terça")).toHaveValue("17:00");
    await expect(canvas.getByLabelText("Início na quarta")).toHaveValue(
      "08:00",
    );
    await expect(
      canvas.getByRole("checkbox", { name: "Quinta" }),
    ).not.toBeChecked();

    // Fim antes do início é recusado antes do envio.
    await userEvent.click(canvas.getByRole("checkbox", { name: "Quarta" }));
    hora(canvas.getByLabelText("Fim na terça"), "07:00");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar expediente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Terça: o fim deve ser depois do início.",
    );
    await expect(args.onSubmit).not.toHaveBeenCalled();

    hora(canvas.getByLabelText("Início na terça"), "07:30");
    hora(canvas.getByLabelText("Fim na terça"), "12:30");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar expediente" }),
    );
    await waitFor(() => expect(args.onSubmit).toHaveBeenCalledOnce());
    await expect(args.onSubmit).toHaveBeenCalledWith([
      { weekday: 1, opens: 480, closes: 1020 },
      { weekday: 2, opens: 450, closes: 750 },
    ]);
    await expect(canvas.queryByRole("alert")).toBeNull();

    // Sem nenhum dia marcado, não há o que repetir.
    await userEvent.click(canvas.getByRole("checkbox", { name: "Segunda" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Terça" }));
    await expect(canvas.queryByRole("button", { name: /^Repetir/ })).toBeNull();
  },
});

export const PausasELimites = meta.story({
  name: "Pausa opcional e limites da unidade mostram o problema de cada dia",
  args: {
    breaks: true,
    limits: {
      1: { opens: 480, closes: 1080 },
      2: null,
      3: null,
      6: { opens: 480, closes: 720 },
    },
    days: [
      { weekday: 1, opens: 480, closes: 1080, breakStart: 720, breakEnd: 780 },
      { weekday: 2, opens: 480, closes: 720, breakStart: null },
    ],
  },
  play: async ({ args, canvas }) => {
    const salvar = canvas.getByRole("button", { name: "Salvar expediente" });
    const erro = async (texto: string) => {
      await userEvent.click(salvar);
      await expect(await canvas.findByRole("alert")).toHaveTextContent(texto);
    };
    await expect(
      canvas.getByLabelText("Início da pausa na segunda"),
    ).toHaveValue("12:00");
    await expect(canvas.getByLabelText("Fim da pausa na segunda")).toHaveValue(
      "13:00",
    );
    await expect(canvas.getByLabelText("Início na segunda")).toHaveAttribute(
      "min",
      "08:00",
    );
    await expect(canvas.getByLabelText("Fim na segunda")).toHaveAttribute(
      "max",
      "18:00",
    );
    await expect(canvas.getByLabelText("Início da pausa na terça")).toHaveValue(
      "",
    );

    // Um dia salvo antes de a unidade fechar precisa ser desmarcado.
    await erro("Terça: a unidade está fechada neste dia.");
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Terça" }));
    await expect(
      canvas.getByRole("checkbox", { name: "Terça" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("group", { name: "Terça" }),
    ).toHaveTextContent("Unidade fechada");
    await expect(
      canvas.getByRole("checkbox", { name: "Quarta" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("group", { name: "Sábado" }),
    ).toHaveTextContent("Unidade aberta das 08:00 às 12:00");
    await expect(
      canvas.getByRole("group", { name: "Domingo" }),
    ).toHaveTextContent("Fechado");

    // Dia novo começa no horário da unidade e não pode passar dele.
    await userEvent.click(canvas.getByRole("checkbox", { name: "Sábado" }));
    await expect(canvas.getByLabelText("Início no sábado")).toHaveValue(
      "08:00",
    );
    await expect(canvas.getByLabelText("Fim no sábado")).toHaveValue("12:00");
    const fimSabado = canvas.getByLabelText("Fim no sábado");
    hora(fimSabado, "13:00");
    // O navegador barra o envio pelo limite do campo...
    await expect(fimSabado).toBeInvalid();
    await userEvent.click(salvar);
    await expect(args.onSubmit).not.toHaveBeenCalled();
    // ...e, onde o campo de horário não aplica o limite, a grade explica o problema.
    fireEvent.submit(canvas.getByRole("form"));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Sábado: fique entre 08:00 e 12:00, o funcionamento da unidade.",
    );
    hora(canvas.getByLabelText("Fim no sábado"), "12:00");

    // A pausa precisa de início e fim, dentro do expediente.
    hora(canvas.getByLabelText("Início da pausa no sábado"), "10:00");
    await erro("Sábado: informe o início e o fim da pausa.");
    hora(canvas.getByLabelText("Fim da pausa no sábado"), "12:00");
    await erro("Sábado: a pausa deve começar e terminar dentro do expediente.");
    hora(canvas.getByLabelText("Início da pausa no sábado"), "");
    await erro("Sábado: informe o início e o fim da pausa.");
    hora(canvas.getByLabelText("Fim da pausa no sábado"), "");

    await userEvent.click(salvar);
    await waitFor(() => expect(args.onSubmit).toHaveBeenCalledOnce());
    await expect(args.onSubmit).toHaveBeenCalledWith([
      { weekday: 1, opens: 480, closes: 1080, breakStart: 720, breakEnd: 780 },
      { weekday: 6, opens: 480, closes: 720, breakStart: null, breakEnd: null },
    ]);
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

let liberar = () => {};
export const FalhaAoSalvar = meta.story({
  name: "Falha ao salvar vira alerta e permite nova tentativa",
  args: { onSubmit: fn(async () => {}) },
  beforeEach: ({ args }) => {
    const submit = args.onSubmit as ReturnType<typeof fn>;
    submit
      .mockRejectedValueOnce(new Error("A agenda tem consultas neste horário."))
      .mockRejectedValueOnce("falha sem Error")
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => (liberar = resolve)),
      );
  },
  play: async ({ args, canvas }) => {
    const salvar = canvas.getByRole("button", { name: "Salvar expediente" });
    await userEvent.click(salvar);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "A agenda tem consultas neste horário.",
    );
    await expect(salvar).toBeEnabled();
    await userEvent.click(salvar);
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent("falha sem Error"),
    );
    // Durante o envio, a grade fica bloqueada e o botão mostra o progresso.
    await userEvent.click(salvar);
    const enviando = await canvas.findByRole("button", { name: "Salvando…" });
    await expect(enviando).toBeDisabled();
    await expect(canvas.getByRole("form")).toHaveAttribute("aria-busy", "true");
    await expect(
      canvas.getByRole("checkbox", { name: "Segunda" }),
    ).toBeDisabled();
    await expect(canvas.queryByRole("alert")).toBeNull();
    liberar();
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Salvar expediente" }),
      ).toBeEnabled(),
    );
    await expect(args.onSubmit).toHaveBeenCalledTimes(3);
  },
});
