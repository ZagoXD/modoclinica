import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Alert, Field } from "../molecules";
import { Button, Input } from "../atoms";
import { FormLayout } from "./form-layout";
import { PageLayout } from "./page-layout";

const meta = preview.meta({ title: "Templates/Layouts" });

export const Pagina = meta.story({
  name: "CP-16 página com coluna complementar",
  render: () => (
    <PageLayout
      title="Agenda"
      description="Consultas da semana."
      actions={<Button>Nova consulta</Button>}
      aside={<p>Filtros</p>}
      asideLabel="Filtros da agenda"
    >
      <p>Grade da agenda</p>
    </PageLayout>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Agenda" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("complementary", { name: "Filtros da agenda" }),
    ).toHaveTextContent("Filtros");
  },
});

export const PaginaSimples = meta.story({
  name: "CP-16 página sem coluna complementar",
  render: () => (
    <PageLayout title="Painel">
      <p>Resumo</p>
    </PageLayout>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole("complementary")).toBeNull();
    await expect(
      canvasElement.querySelector(".page-layout-body"),
    ).not.toHaveClass("with-aside");
  },
});

export const Formulario = meta.story({
  name: "CP-16 formulário nomeado bloqueia os campos e mostra o retorno",
  args: {
    onSubmit: fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    ),
  },
  render: (args) => (
    <div style={{ display: "grid", gap: 16 }}>
      <FormLayout
        label="Novo paciente"
        onSubmit={args.onSubmit}
        actions={<Button type="submit">Salvar</Button>}
        extra={<p>Campos extras</p>}
        feedback={<Alert tone="success">Operação concluída.</Alert>}
      >
        <Field label="Nome">
          {(control) => <Input {...control} name="nome" />}
        </Field>
      </FormLayout>
      <FormLayout label="Bloqueado" onSubmit={args.onSubmit} busy disabled>
        <Field label="Telefone">{(control) => <Input {...control} />}</Field>
      </FormLayout>
    </div>
  ),
  play: async ({ args, canvas }) => {
    const form = canvas.getByRole("form", { name: "Novo paciente" });
    await expect(form).toHaveAttribute("aria-busy", "false");
    await userEvent.type(canvas.getByLabelText("Nome"), "Paciente Sintético");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Operação concluída.",
    );
    await expect(
      canvas.getByRole("form", { name: "Bloqueado" }),
    ).toHaveAttribute("aria-busy", "true");
    await expect(canvas.getByLabelText("Telefone")).toBeDisabled();
  },
});
