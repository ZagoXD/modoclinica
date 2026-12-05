import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor } from "storybook/test";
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

export const NovoPaciente = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("textbox", { name: "Nome do paciente" }),
    ).toBeRequired();
    await expect(
      canvas.getByRole("option", { name: "Convênio QA" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Cadastrar paciente" }),
    ).toBeVisible();
  },
});

export const Cadastrar = meta.story({
  args: { onSave: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText("Dentista do paciente"),
      "dentista-qa",
    );
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      "Paciente recém-cadastrado",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Cadastrar paciente" }),
    );
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith("paciente-novo-qa", false),
    );
  },
});

export const CpfDuplicadoSimulado = meta.story({
  args: { onOpen: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText("Dentista do paciente"),
      "dentista-qa",
    );
    await userEvent.type(
      canvas.getByLabelText("Nome do paciente"),
      "Paciente existente",
    );
    await userEvent.type(canvas.getByLabelText("CPF"), "52998224725");
    await userEvent.click(
      canvas.getByRole("button", { name: "Cadastrar paciente" }),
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
