import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DomainQuotes } from "./domain-quotes";

const meta = preview.meta({ title: "Módulos/Cotações de Domínio" });
const root = "/api/v1/clinic/site/quotes";
const offered = {
  id: "registro-sintetico",
  hostname: "clinica-cotada.example.test",
  registrar: "Registro sintético",
  version: 2,
  operation: "registration",
  periodMonths: 12,
  amountCents: 4200,
  currency: "BRL",
  expiresAt: "2026-12-13T18:00:00Z",
  state: "offered",
};

export const CupomBloqueiaCompra = meta.story({
  render: () => <DomainQuotes editable />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () => HttpResponse.json([offered])),
      http.post(root + "/" + offered.id + "/accept", () =>
        HttpResponse.json(
          {
            code: "billing_upgrade_required",
            title: "Assine para aceitar a cotação.",
          },
          { status: 409 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Aceitar versão 2" }),
    );
    await expect(
      await canvas.findByRole("link", { name: "Ver planos e assinatura" }),
    ).toHaveAttribute("href", "/painel#assinatura");
    await expect(
      canvas.getByRole("button", { name: "Aceitar versão 2" }),
    ).toBeVisible();
  },
});

export const RecuperaFalhaERegistraAceite = meta.story({
  render: () => <DomainQuotes editable />,
  beforeEach: ({ msw }) => {
    let available = offered;
    let attempts = 0;
    msw.use(
      http.get(root, () => HttpResponse.json([available])),
      http.post(root + "/" + offered.id + "/accept", async ({ request }) => {
        if (
          ((await request.json()) as { version: number }).version !==
          offered.version
        )
          return HttpResponse.json(
            { title: "Aceite inválido." },
            { status: 422 },
          );
        if (++attempts === 1)
          return HttpResponse.json(
            { title: "Falha ao registrar o aceite." },
            { status: 503 },
          );
        available = { ...offered, state: "accepted" };
        return HttpResponse.json(available);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/42,00 avulso/)).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Aceitar versão 2" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Falha ao registrar o aceite.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Aceitar versão 2" }),
    );
    await expect(
      await canvas.findByText("Aceite enviado à operação."),
    ).toBeVisible();
    await expect(await canvas.findByText(/Aceite registrado/)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar versão 2" }),
    ).toBeNull();
  },
});

export const HistoricoEmModoLeitura = meta.story({
  render: () => <DomainQuotes editable={false} />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () =>
        HttpResponse.json([
          offered,
          {
            ...offered,
            id: "renovacao-expirada",
            hostname: "clinica-antiga.example.test",
            version: 1,
            operation: "renewal",
            state: "expired",
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Prazo encerrado/)).toBeVisible();
    await expect(canvas.getByText(/Renovação/)).toBeVisible();
    await expect(
      canvas.getByRole("list", { name: "Histórico de cotações" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar versão 2" }),
    ).toBeNull();
  },
});

export const RecarregaListaVazia = meta.story({
  render: () => <DomainQuotes editable />,
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      http.get(root, () =>
        ++attempts === 1
          ? HttpResponse.json(
              { title: "Não foi possível consultar a lista." },
              { status: 503 },
            )
          : HttpResponse.json([]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar a lista.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar cotações" }),
    );
    await expect(
      await canvas.findByText("Nenhuma cotação disponível."),
    ).toBeVisible();
  },
});
