import { delay, http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import type { Entity } from "@/shared/api";
import { Editor } from "./editor";
import { field } from "./fields";
import { text } from "./form-data";

type Unidade = Entity & { name: string };
const unidades: Unidade[] = [
  { id: "unit-centro", name: "Unidade Centro", state: "active" },
  { id: "unit-norte", name: "Unidade Norte", active: false },
  { id: "unit-sul", name: "Unidade Sul", state: "pending-review" },
  { id: "unit-leste", name: "Unidade Leste" },
];

const meta = preview.meta({
  title: "Formulários/Editor",
  component: Editor<Unidade>,
  args: {
    title: "Unidades",
    singular: "unidade",
    path: "/units",
    editable: true,
    fields: (row?: Unidade) => [
      field("name", "Nome", { required: true, initial: row?.name }),
    ],
    payload: (data: FormData) => ({ name: text(data, "name") }),
  },
});

const lista = (rows: () => Unidade[], calls?: { count: number }) =>
  http.get("/api/v1/units", async () => {
    if (calls) calls.count++;
    await delay(20);
    return HttpResponse.json(rows());
  });

export const Lista = meta.story({
  name: "CP-04 lista registros com estado e inatividade",
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(lista(() => unidades));
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Carregando…" }),
    ).toBeVisible();
    const itens = await canvas.findAllByRole("listitem");
    await expect(itens.map((item) => item.textContent)).toEqual([
      "Unidade CentroAtivo",
      "Unidade NorteInativo",
      "Unidade Sulpending-review",
      "Unidade Leste",
    ]);
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Adicionar unidade" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Unidade Centro" }),
    );
    await expect(
      canvas.getByRole("button", { name: "Unidade Centro" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.queryByRole("form")).toBeNull();
  },
});

export const Vazia = meta.story({
  name: "CP-04 lista vazia orienta o cadastro",
  beforeEach: ({ msw }) => {
    msw.use(lista(() => []));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Nenhum registro.")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Adicionar unidade" }),
    ).toBeVisible();
  },
});

export const EscritaRejeitadaSimulada = meta.story({
  name: "CP-04 erro de escrita retém o nome e cria após corrigir",
  beforeEach: ({ msw }) => {
    const records: Unidade[] = [];
    msw.use(
      lista(() => records),
      http.post("/api/v1/units", async ({ request }) => {
        const { name } = (await request.json()) as { name: string };
        if (name === "Unidade duplicada")
          return HttpResponse.json(
            { title: "Unidade já cadastrada." },
            { status: 409 },
          );
        const created = { id: "unidade-nova", name };
        records.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Adicionar unidade" }),
    );
    const name = canvas.getByLabelText("Nome");
    const submit = canvas.getByRole("button", { name: "Salvar" });
    await userEvent.type(name, "Unidade duplicada");
    await userEvent.click(submit);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Unidade já cadastrada.",
    );
    await expect(name).toHaveValue("Unidade duplicada");
    await userEvent.clear(name);
    await userEvent.type(name, "Unidade revisada");
    await userEvent.click(submit);
    await expect(
      await canvas.findByRole("button", { name: "Unidade revisada" }),
    ).toBeVisible();
  },
});

export const FalhaNaLeitura = meta.story({
  name: "CP-04 falha na leitura aparece como alerta",
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/units", () =>
        HttpResponse.json(
          {
            title: "A assinatura da clínica está suspensa.",
            code: "clinic_suspended",
          },
          { status: 403 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "A assinatura da clínica está suspensa.",
    );
    await expect(canvas.queryByRole("list")).toBeNull();
  },
});

const criado: { body?: unknown; header?: string | null } = {};
export const Criacao = meta.story({
  name: "CP-04 cria registro, recarrega e seleciona o novo",
  args: { onChanged: fn() },
  beforeEach: ({ msw }) => {
    let rows: Unidade[] = [];
    msw.use(
      lista(() => rows),
      http.post("/api/v1/units", async ({ request }) => {
        criado.body = await request.json();
        criado.header = request.headers.get("X-Odonto-Request");
        rows = [{ id: "unit-nova", name: "Unidade Nova" }];
        return HttpResponse.json({ id: "unit-nova" }, { status: 201 });
      }),
    );
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Adicionar unidade" }),
    );
    await expect(
      canvas.getByRole("heading", { name: "Adicionar unidade" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Adicionar unidade" }),
    ).toBeNull();
    await userEvent.type(canvas.getByLabelText("Nome"), "Unidade Nova");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    const nova = await canvas.findByRole("button", { name: "Unidade Nova" });
    await expect(criado).toEqual({
      body: { name: "Unidade Nova" },
      header: "1",
    });
    await expect(nova).toHaveAttribute("aria-pressed", "true");
    await expect(
      canvas.getByRole("heading", { name: "Unidade Nova" }),
    ).toBeVisible();
    await expect(canvas.getByLabelText("Nome")).toHaveValue("Unidade Nova");
    await expect(args.onChanged).toHaveBeenCalledOnce();
  },
});

const editado: { body?: unknown } = {};
export const Edicao = meta.story({
  name: "CP-04 edita o registro selecionado com PUT",
  beforeEach: ({ msw }) => {
    let rows: Unidade[] = [{ id: "unit-centro", name: "Unidade Centro" }];
    msw.use(
      lista(() => rows),
      http.put("/api/v1/units/unit-centro", async ({ request }) => {
        editado.body = await request.json();
        rows = [{ id: "unit-centro", name: "Unidade Centro Sul" }];
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Unidade Centro" }),
    );
    const nome = canvas.getByLabelText("Nome");
    await expect(nome).toHaveValue("Unidade Centro");
    await userEvent.clear(nome);
    await userEvent.type(nome, "Unidade Centro Sul");
    await userEvent.click(canvas.getByRole("button", { name: "Salvar" }));
    await expect(
      await canvas.findByRole("button", { name: "Unidade Centro Sul" }),
    ).toBeVisible();
    await expect(editado.body).toEqual({ name: "Unidade Centro Sul" });
    // Comportamento atual: a recarga remonta o formulário com o valor salvo e descarta a
    // confirmação. A FE-12 revisa esse retorno ao reescrever a tela.
    await waitFor(() =>
      expect(canvas.getByLabelText("Nome")).toHaveValue("Unidade Centro Sul"),
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

const leituras = { count: 0 };
export const DetalhePersonalizado = meta.story({
  name: "CP-04 detalhe próprio substitui o formulário e recarrega a lista",
  args: {
    customEdit: true,
    renderDetail: (row: Unidade, reload: () => void) => (
      <section aria-label="Detalhe da unidade">
        <p>Expediente de {row.name}</p>
        <button onClick={reload}>Atualizar lista</button>
      </section>
    ),
  },
  beforeEach: ({ msw }) => {
    leituras.count = 0;
    msw.use(lista(() => unidades.slice(0, 2), leituras));
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Unidade Norte" }),
    );
    const detalhe = canvas.getByRole("region", { name: "Detalhe da unidade" });
    await expect(detalhe).toHaveTextContent("Expediente de Unidade Norte");
    await expect(canvas.queryByRole("form")).toBeNull();
    await userEvent.click(
      within(detalhe).getByRole("button", { name: "Atualizar lista" }),
    );
    await waitFor(() => expect(leituras.count).toBe(2));
    await userEvent.click(
      canvas.getByRole("button", { name: "Adicionar unidade" }),
    );
    await expect(
      canvas.queryByRole("region", { name: "Detalhe da unidade" }),
    ).toBeNull();
    await expect(
      canvas.getByRole("heading", { name: "Adicionar unidade" }),
    ).toBeVisible();
  },
});
