import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { DomainRegistrar } from "./domain-registrar";

const route = "/api/v1/clinic/site/registrar";
const hostname = "clinica-exemplo.net";
const meta = preview.meta({
  title: "Módulos/Registro de domínio",
  component: DomainRegistrar,
  args: { hostname: "clinica-exemplo.com", editable: true, onLinked: () => {} },
});

export const SelecionaCompraEVincula = meta.story({
  beforeEach: ({ msw }) => {
    let state = "";
    let rejected = true;
    const order = () => ({
      hostname,
      registrationUsd: 10,
      renewalUsd: 12,
      state,
    });
    msw.use(
      http.get(route + "/order", () =>
        state
          ? HttpResponse.json(order())
          : new HttpResponse(null, { status: 204 }),
      ),
      http.get(route + "/quote", () =>
        HttpResponse.json([
          {
            name: "clinica-exemplo.com",
            registrable: false,
            reason: "domain_unavailable",
            pricing: null,
          },
          {
            name: hostname,
            registrable: true,
            reason: null,
            pricing: {
              currency: "USD",
              registration_cost: "10.00",
              renewal_cost: "12.00",
            },
          },
        ]),
      ),
      http.post(route + "/order", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          hostname,
          registrationUsd: 10,
          renewalUsd: 12,
        });
        if (rejected) {
          rejected = false;
          return HttpResponse.json(
            {
              title: "Confira a assinatura.",
              code: "billing_upgrade_required",
            },
            { status: 409 },
          );
        }
        state = "pending";
        return HttpResponse.json(order());
      }),
      http.post(route + "/order/refresh", () => {
        state = "linked";
        return HttpResponse.json(order());
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Indisponível para registro."),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: `Selecionar ${hostname}` }),
    );
    for (const [name, value] of [
      ["Nome do titular", "Pessoa Exemplo"],
      ["E-mail do titular", "qa@example.test"],
      ["Telefone do titular", "+55.1630004321"],
      ["Endereço completo", "Rua Exemplo, 20"],
      ["Cidade", "Ribeirão Preto"],
      ["UF", "SP"],
      ["CEP", "14000000"],
    ]) {
      await userEvent.type(
        canvas.getByRole("textbox", { name: new RegExp(`^${name}$`) }),
        value,
      );
    }
    const confirm = canvas.getByRole("button", {
      name: "Confirmar compra do domínio",
    });
    await userEvent.click(confirm);
    await expect(
      await canvas.findByRole("link", { name: "Ver planos e assinatura" }),
    ).toBeVisible();
    await userEvent.click(confirm);
    await expect(
      await canvas.findByText(/Registro em andamento na Cloudflare/),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar registro e HTTPS" }),
    );
    await expect(
      await canvas.findByText(/Domínio registrado e vinculado/),
    ).toBeVisible();
  },
});

export const AcompanhaRegistroAutomaticamente = meta.story({
  beforeEach: ({ msw }) => {
    let state = "registered";
    const current = () => ({
      hostname,
      registrationUsd: 10,
      renewalUsd: 12,
      state,
    });
    msw.use(
      http.get(route + "/order", () => HttpResponse.json(current())),
      http.post(route + "/order/refresh", () => {
        state = "linked";
        return HttpResponse.json(current());
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Aguardando DNS e HTTPS/),
    ).toBeVisible();
    await expect(
      await canvas.findByText(
        /Domínio registrado e vinculado/,
        {},
        { timeout: 3000 },
      ),
    ).toBeVisible();
  },
});

export const RecuperaConsultaEConfereTitular = meta.story({
  beforeEach: ({ msw }) => {
    let orderReads = 0;
    let stage = "pending";
    const current = () => ({
      hostname,
      registrationUsd: 10,
      renewalUsd: 12,
      state: stage,
    });
    msw.use(
      http.get(route + "/order", () => {
        if (orderReads++ === 0)
          return HttpResponse.json(
            { title: "Registro indisponível" },
            { status: 503 },
          );
        return HttpResponse.json(current());
      }),
      http.post(route + "/order/refresh", () => {
        if (stage === "pending") {
          stage = "action_required";
          return HttpResponse.json(
            { title: "Erro na consulta automática" },
            { status: 503 },
          );
        }
        return HttpResponse.json(current());
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Registro indisponível"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Recarregar registro" }),
    );
    await expect(
      await canvas.findByText(
        "Erro na consulta automática",
        {},
        { timeout: 3500 },
      ),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Verificar registro e HTTPS" }),
    );
    await expect(
      await canvas.findByText(/Confira o e-mail do titular/),
    ).toBeVisible();
  },
});

export const ReconsultaExtensaoEListaVazia = meta.story({
  args: { editable: false },
  beforeEach: ({ msw }) => {
    let calls = 0;
    msw.use(
      http.get(route + "/order", () => new HttpResponse(null, { status: 204 })),
      http.get(route + "/quote", () => {
        switch (calls++) {
          case 0:
            return HttpResponse.json(
              { title: "Cotação indisponível" },
              { status: 503 },
            );
          case 1:
            return HttpResponse.json([]);
          default:
            return HttpResponse.json([
              {
                name: hostname,
                registrable: false,
                reason: "extension_not_supported_via_api",
                pricing: null,
              },
              {
                name: "alternativo.com",
                registrable: true,
                reason: null,
                pricing: {
                  currency: "USD",
                  registration_cost: "4.00",
                  renewal_cost: "5.00",
                },
              },
            ]);
        }
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cotação indisponível")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar cotação" }),
    );
    await expect(
      await canvas.findByText("Nenhum domínio disponível para esta busca."),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar cotação" }),
    );
    await expect(
      await canvas.findByText(
        "Extensão indisponível para registro pelo painel.",
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Selecionar alternativo.com" }),
    ).toBeNull();
  },
});
