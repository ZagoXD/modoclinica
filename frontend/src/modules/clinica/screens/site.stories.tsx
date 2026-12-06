import { http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ClinicSiteEditor } from "./site";

const meta = preview.meta({ title: "Módulos/Site da Clínica" });
const root = "/api/v1/clinic/site";

export const DominioVerificadoSemAdicional = meta.story({
  render: () => <ClinicSiteEditor editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json({
          hostname: "site.example.test",
          verified: true,
          publicationAllowed: false,
          publishedAt: null,
          draft: {
            name: "Clínica de teste",
            intro: "Rascunho preservado",
            layout: "clareza",
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Ative o adicional Site antes de publicar."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Salvar rascunho" }),
    ).toBeEnabled();
    await expect(
      canvas.queryByRole("button", { name: "Publicar site" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: /reverter publicação/i }),
    ).toBeNull();
  },
});
const draft = {
  name: "Clínica Demo",
  intro: "A apresentação pública da clínica.",
  layout: "clareza",
};

export const DominioAindaNaoVinculado = meta.story({
  render: () => <ClinicSiteEditor editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json(
          { title: "Recurso não encontrado." },
          { status: 404 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        "A operação ainda precisa vincular um domínio à clínica.",
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Publicar site" }),
    ).toBeNull();
  },
});

export const EdicaoEPublicacao = meta.story({
  render: () => <ClinicSiteEditor editable />,
  beforeEach: ({ msw }) => {
    let state = {
      hostname: "clinica-a.example.test",
      verified: true,
      publicationAllowed: true,
      draft,
      publishedAt: null as string | null,
    };
    let first = true;
    msw.use(
      http.get(root, () => HttpResponse.json(state)),
      http.put(root + "/draft", async ({ request }) => {
        if (first) {
          first = false;
          return HttpResponse.json(
            { title: "Falha ao salvar rascunho." },
            { status: 503 },
          );
        }
        state = { ...state, draft: (await request.json()) as typeof draft };
        return HttpResponse.json(state);
      }),
      http.post(root + "/rollback", () => {
        state = { ...state, draft };
        return HttpResponse.json(state);
      }),
      http.post(root + "/publication", () => {
        state = { ...state, publishedAt: "2026-12-06T15:30:00Z" };
        return HttpResponse.json(state);
      }),
    );
  },
  play: async ({ canvas }) => {
    const name = await canvas.findByRole("textbox", { name: "Nome público" });
    await userEvent.clear(name);
    await userEvent.type(name, "Clínica Demo Editada");
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar rascunho" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Falha ao salvar rascunho.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Salvar rascunho" }),
    );
    await expect(await canvas.findByText("Rascunho salvo")).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Publicar site" }),
    );
    await expect(await canvas.findByText("Site publicado")).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Restaurar publicação anterior",
      }),
    );
    await expect(
      await canvas.findByText("Publicação anterior restaurada"),
    ).toBeVisible();
  },
});

export const AguardandoDominio = meta.story({
  render: () => <ClinicSiteEditor editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json({
          hostname: "clinica-a.example.test",
          verified: false,
          draft: null,
          publishedAt: null,
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Aguardando verificação/),
    ).toBeVisible();
    await expect(
      canvas.getByRole("textbox", { name: "Nome público" }),
    ).toBeDisabled();
    await expect(
      canvas.queryByRole("button", { name: "Salvar rascunho" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Publicar site" }),
    ).toBeNull();
  },
});

export const PreviaSemDominioVerificado = meta.story({
  render: () => <ClinicSiteEditor editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json({
          hostname: "clinica-a.example.test",
          verified: false,
          draft: {
            ...draft,
            phone: "+551140002001",
            address: "Rua da Clínica, 100",
            services: "Avaliação e limpeza",
          },
          publishedAt: null,
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByText("Prévia do rascunho salvo"));
    const presentation = within(
      canvas.getByRole("region", { name: "Informações da clínica" }),
    );
    await expect(
      presentation.getByRole("heading", { name: "Clínica Demo" }),
    ).toBeVisible();
    await expect(presentation.getByText("Avaliação e limpeza")).toBeVisible();
    await expect(presentation.getByText("Rua da Clínica, 100")).toBeVisible();
    await expect(
      presentation.getByText("Telefone público +551140002001"),
    ).toBeVisible();
    await expect(
      presentation.queryByRole("link", { name: "Falar com a clínica" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Publicar site" }),
    ).toBeNull();
  },
});

export const RascunhoAposEncerramento = meta.story({
  render: () => <ClinicSiteEditor editable includeDomainExits />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json({
          hostname: null,
          verified: false,
          draft,
          publishedAt: null,
        }),
      ),
      http.get(root + "/exits", () =>
        HttpResponse.json([
          {
            id: "encerramento-sintetico",
            hostname: "clinica-antiga.example.test",
            kind: "closure",
            requestedAt: "2026-12-06T15:30:00Z",
            completedAt: "2026-12-07T15:30:00Z",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/precisa vincular um domínio/),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("textbox", { name: "Nome público" }),
    ).toHaveValue(draft.name);
    await expect(
      await canvas.findByText(/Encerramento de .* · Concluído/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Publicar site" }),
    ).toBeNull();
  },
});
