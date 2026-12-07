import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { PatientForm } from "./patient-form";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Formulário de cadastro",
  component: PatientForm,
  args: {
    dentists: [{ id: "dentista-qa", name: "Dentista QA", state: "active" }],
    plans: [{ id: "convenio-qa", name: "Convênio QA", active: true }],
    admin: true,
    onSave: fn(),
    onOpen: fn(),
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/patients", async ({ request }) => {
        const { cpf } = (await request.json()) as { cpf: string | null };
        if (cpf === "52998224725")
          return HttpResponse.json(
            {
              title: "CPF já cadastrado",
              code: "duplicate_cpf",
              patientId: "paciente-existente-qa",
            },
            { status: 409 },
          );
        return HttpResponse.json(
          { id: "paciente-novo-qa", repeatedPhone: false },
          { status: 201 },
        );
      }),
    );
  },
});

type Canvas = ReturnType<typeof within>;

/** Abre o campo de escolha com busca e clica na opção pelo nome. */
async function choose(scope: Canvas, label: string, option: string) {
  const input = scope.getByLabelText(label);
  await userEvent.click(input);
  await userEvent.click(
    await listOf(input).findByRole("option", { name: option }),
  );
}

/** Lista aberta pelo campo de escolha. */
function listOf(input: HTMLElement) {
  const list = document.getElementById(
    input.getAttribute("aria-controls") ?? "",
  );
  if (!list) throw new Error("Lista fechada.");
  return within(list);
}

export const NovoPaciente = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("textbox", { name: "Nome do paciente" }),
    ).toBeRequired();
    const plan = canvas.getByRole("combobox", { name: "Convênio do paciente" });
    await userEvent.click(plan);
    await expect(
      listOf(plan).getByRole("option", { name: "Convênio QA" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    ).toBeVisible();
  },
});

export const Cadastrar = meta.story({
  args: { onSave: fn() },
  play: async ({ args, canvas }) => {
    await choose(canvas, "Dentista do paciente", "Dentista QA");
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      "Paciente recém-cadastrado",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    );
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith("paciente-novo-qa", false),
    );
  },
});

export const CpfDuplicadoSimulado = meta.story({
  args: { onOpen: fn() },
  play: async ({ args, canvas }) => {
    await choose(canvas, "Dentista do paciente", "Dentista QA");
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      "Paciente existente",
    );
    await userEvent.type(canvas.getByLabelText("CPF"), "52998224725");
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar paciente" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "CPF já cadastrado",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Abrir cadastro existente" }),
    );
    await expect(args.onOpen).toHaveBeenCalledWith("paciente-existente-qa");
  },
});
