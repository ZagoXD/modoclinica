import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { PatientForm } from "./patient-form";

const meta = preview.meta({
  title: "Componentes de domínio/Pacientes/Formulário de cadastro",
  component: PatientForm,
});

export const NovoPaciente = meta.story({
  args: {
    dentists: [{ id: "dentista-qa", name: "Dentista QA", state: "active" }],
    plans: [{ id: "convenio-qa", name: "Convênio QA", active: true }],
    admin: true,
    onSave: fn(),
    onOpen: fn(),
  },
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
