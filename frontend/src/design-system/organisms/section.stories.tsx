import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "../atoms";
import { Card } from "./card";
import { PageHeader } from "./page-header";
import { Section } from "./section";

const meta = preview.meta({ title: "Organismos/Seções" });

export const Secoes = meta.story({
  name: "CP-13 seção e cabeçalho nomeiam a região pelo título",
  render: () => (
    <div>
      <PageHeader
        title="Pacientes"
        description="Cadastro e histórico da clínica."
        actions={<Button>Novo paciente</Button>}
      />
      <Section
        title="Aniversariantes"
        description="Próximos 7 dias."
        actions={<Button variant="ghost">Ver todos</Button>}
      >
        <p>Nenhum aniversário.</p>
      </Section>
      <Section title="Subseção" level={3} />
      <Card
        title="Resumo"
        description="Dados sintéticos."
        actions={<Button size="sm">Atualizar</Button>}
      >
        <p>Conteúdo</p>
      </Card>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Pacientes" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText("Cadastro e histórico da clínica."),
    ).toBeInTheDocument();
    const secao = canvas.getByRole("region", { name: "Aniversariantes" });
    await expect(secao).toHaveTextContent("Próximos 7 dias.");
    await expect(
      canvas.getByRole("heading", { level: 3, name: "Subseção" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("region", { name: "Resumo" })).toHaveClass(
      "card",
    );
  },
});

export const Simples = meta.story({
  name: "CP-13 cabeçalho sem descrição nem ações",
  render: () => <PageHeader title="Agenda" />,
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector(".page-header-actions"),
    ).toBeNull();
    await expect(canvasElement.querySelector(".page-header-text p")).toBeNull();
  },
});
