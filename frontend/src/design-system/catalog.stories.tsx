import { expect } from "storybook/test";
import preview from "../../.storybook/preview";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  type Column,
  DataTable,
  EmptyState,
  Field,
  FormLayout,
  Icon,
  IconButton,
  Input,
  PageLayout,
  Radio,
  Section,
  Select,
  SkeletonText,
  StatusBadge,
  Tabs,
  Textarea,
} from ".";

type Linha = { id: string; paciente: string; status: string; valor: string };

const colunas: Column<Linha>[] = [
  { key: "paciente", header: "Paciente", cell: (row) => row.paciente },
  {
    key: "status",
    header: "Situação",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  { key: "valor", header: "Valor", cell: (row) => row.valor, align: "end" },
];

const linhas: Linha[] = [
  {
    id: "1",
    paciente: "Paciente Sintético com Nome Composto Bastante Comprido",
    status: "confirmed",
    valor: "R$ 180,00",
  },
  { id: "2", paciente: "Paciente Dois", status: "absent", valor: "R$ 95,00" },
  { id: "3", paciente: "Paciente Três", status: "cancelled", valor: "R$ 0,00" },
];

function Catalogo() {
  return (
    <PageLayout
      title="Catálogo de componentes"
      description="Todos os componentes do design system com dados sintéticos."
      actions={
        <>
          <Button>Primário</Button>
          <Button variant="secondary">Secundário</Button>
        </>
      }
      aside={
        <Alert tone="info" title="Dica">
          Use Tab para percorrer a página.
        </Alert>
      }
      asideLabel="Avisos"
    >
      <Section title="Botões e selos">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Button variant="ghost">Discreto</Button>
          <Button variant="danger">Cancelar consulta</Button>
          <Button size="sm">Pequeno</Button>
          <Button size="lg" loading loadingLabel="Enviando…">
            Enviar
          </Button>
          <Button disabled>Desabilitado</Button>
          <IconButton label="Adicionar">
            <Icon name="mais" />
          </IconButton>
          <StatusBadge status="scheduled" />
          <StatusBadge status="completed" />
          <StatusBadge status="draft" />
          <StatusBadge status="grace" />
          <Badge tone="new">Novo</Badge>
        </div>
      </Section>
      <Section title="Formulário">
        <FormLayout
          label="Cadastro sintético"
          onSubmit={(event) => event.preventDefault()}
          actions={<Button type="submit">Salvar</Button>}
          feedback={<Alert tone="success">Operação concluída.</Alert>}
        >
          <Field
            label="Nome completo"
            hint="Como aparece no documento."
            required
          >
            {(control) => (
              <Input {...control} defaultValue="Paciente Sintético" />
            )}
          </Field>
          <Field label="CPF" error="Informe os 11 dígitos.">
            {(control) => <Input {...control} defaultValue="123" />}
          </Field>
          <Field label="Dentista">
            {(control) => (
              <Select {...control} placeholder="Selecione">
                <option value="a">Dra. Sintética</option>
              </Select>
            )}
          </Field>
          <Field label="Observações" optional>
            {(control) => <Textarea {...control} />}
          </Field>
          <Checkbox label="Enviar lembrete por e-mail" defaultChecked />
          <fieldset>
            <legend>Modalidade</legend>
            <Radio
              name="catalogo-modalidade"
              label="Particular"
              defaultChecked
            />
            <Radio name="catalogo-modalidade" label="Convênio" />
          </fieldset>
        </FormLayout>
      </Section>
      <Section title="Estados">
        <div style={{ display: "grid", gap: 8 }}>
          <Alert tone="warning" title="Período de carência">
            O plano vence em 3 dias.
          </Alert>
          <Alert tone="danger">Não foi possível salvar.</Alert>
          <SkeletonText lines={2} />
          <EmptyState
            title="Nenhum paciente."
            action={<Button>Cadastrar paciente</Button>}
          />
        </div>
      </Section>
      <Section title="Abas e tabela">
        <Tabs
          label="Visões"
          items={[
            {
              id: "tabela",
              label: "Tabela",
              content: (
                <DataTable
                  caption="Consultas"
                  columns={colunas}
                  rows={linhas}
                  rowKey={(row) => row.id}
                />
              ),
            },
            { id: "outra", label: "Outra visão", content: <p>Outra visão</p> },
          ]}
        />
      </Section>
    </PageLayout>
  );
}

const meta = preview.meta({
  title: "Catálogo/Matriz",
  render: () => <Catalogo />,
  parameters: { layout: "fullscreen" },
});

/** Largura e tema aplicados, e nenhuma rolagem horizontal na página. */
const confere = (theme: string, largura: number) => async () => {
  await expect(window.innerWidth).toBe(largura);
  await expect(document.documentElement.dataset.theme).toBe(theme);
  const raiz = document.documentElement;
  await expect(raiz.scrollWidth).toBeLessThanOrEqual(raiz.clientWidth);
};

export const ClaroCelular = meta.story({
  name: "CP-17 claro em 360 px sem rolagem horizontal",
  globals: { theme: "light", viewport: { value: "celular", isRotated: false } },
  play: confere("light", 360),
});

export const ClaroTablet = meta.story({
  name: "CP-17 claro em 768 px sem rolagem horizontal",
  globals: { theme: "light", viewport: { value: "tablet", isRotated: false } },
  play: confere("light", 768),
});

export const ClaroDesktop = meta.story({
  name: "CP-17 claro em 1440 px sem rolagem horizontal",
  globals: { theme: "light", viewport: { value: "desktop", isRotated: false } },
  play: confere("light", 1440),
});

export const EscuroCelular = meta.story({
  name: "CP-17 escuro em 360 px sem rolagem horizontal",
  globals: { theme: "dark", viewport: { value: "celular", isRotated: false } },
  play: confere("dark", 360),
});

export const EscuroTablet = meta.story({
  name: "CP-17 escuro em 768 px sem rolagem horizontal",
  globals: { theme: "dark", viewport: { value: "tablet", isRotated: false } },
  play: confere("dark", 768),
});

export const EscuroDesktop = meta.story({
  name: "CP-17 escuro em 1440 px sem rolagem horizontal",
  globals: { theme: "dark", viewport: { value: "desktop", isRotated: false } },
  play: confere("dark", 1440),
});
