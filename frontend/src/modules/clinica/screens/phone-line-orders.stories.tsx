import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { PhoneLineOrders } from "./phone-line-orders";

const route = "/api/v1/clinic/whatsapp/line-orders";
const offer = {
  id: "line-quote",
  areaCode: "16",
  state: "offered",
  offerVersion: 2,
  monthlyCents: 4900,
  setupCents: 2000,
  expiresAt: "2027-12-07T12:00:00Z",
  providerReference: null,
};

const meta = preview.meta({
  title: "Módulos/Linha dedicada",
  component: PhoneLineOrders,
  args: { editable: true },
});

export const ConsultaAprovacaoECompra = meta.story({
  args: { regulatory: true },
  beforeEach: ({ msw }) => {
    let state = "requested";
    let proof = "checking";
    const order = () => ({
      ...offer,
      state,
      quotedNumber: "+551623980421",
      providerMonthlyUsd: 4.25,
    });
    const proofPath = `${route}/${offer.id}/regulatory`;
    msw.use(
      http.get(route, () => HttpResponse.json([order()])),
      http.post(route + "/quote", async ({ request }) => {
        await expect(await request.json()).toEqual({ areaCode: "16" });
        state = "offered";
        return HttpResponse.json(order());
      }),
      http.get(proofPath, () =>
        HttpResponse.json({ enabled: true, state: proof, validUntil: null }),
      ),
      http.post(proofPath + "/refresh", () => {
        proof = "approved";
        return HttpResponse.json({
          enabled: true,
          state: proof,
          validUntil: null,
        });
      }),
      http.post(`${route}/${offer.id}/purchase`, async ({ request }) => {
        await expect(await request.json()).toEqual({
          offerVersion: offer.offerVersion,
        });
        state = state === "purchase_review" ? "provisioned" : "purchase_review";
        return HttpResponse.json(order());
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Consultar cotação na Twilio",
      }),
    );
    await expect(
      await canvas.findByText("Em análise pela Twilio"),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Comprar linha" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Consultar análise da Twilio" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Comprar linha" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Consultar resultado da compra",
      }),
    );
    await expect(await canvas.findByText(/Linha contratada/)).toBeVisible();
  },
});

export const CupomVeCotacaoMasCompraExigeAssinatura = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () => HttpResponse.json([offer])),
      http.post(route + "/" + offer.id + "/accept", () =>
        HttpResponse.json(
          {
            code: "billing_upgrade_required",
            title: "Assine para contratar a linha.",
          },
          { status: 409 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Aceitar cotação da linha" }),
    );
    await expect(
      await canvas.findByRole("link", { name: "Ver planos e assinatura" }),
    ).toHaveAttribute("href", "/painel#assinatura");
  },
});

export const SolicitarEAceitar = meta.story({
  beforeEach: ({ msw }) => {
    let readFailed = true;
    let acceptFailed = true;
    let current: typeof offer | undefined;
    msw.use(
      http.get(route, async () => {
        await delay(50);
        if (readFailed) {
          readFailed = false;
          return HttpResponse.json(
            { title: "Não foi possível consultar as solicitações." },
            { status: 503 },
          );
        }
        return HttpResponse.json(current ? [current] : []);
      }),
      http.post(route, async ({ request }) => {
        const input = (await request.json()) as { areaCode: string };
        if (input.areaCode !== "16") {
          return HttpResponse.json(
            { title: "Informe um DDD válido." },
            { status: 400 },
          );
        }
        current = offer;
        return HttpResponse.json(current);
      }),
      http.post(`${route}/${offer.id}/accept`, async ({ request }) => {
        const input = (await request.json()) as { offerVersion: number };
        if (acceptFailed || input.offerVersion !== 2) {
          acceptFailed = false;
          return HttpResponse.json(
            { title: "Atualize para ver a cotação vigente." },
            { status: 409 },
          );
        }
        current = { ...offer, state: "accepted" };
        return HttpResponse.json(current);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Não foi possível consultar as solicitações.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar solicitações" }),
    );
    const input = await canvas.findByLabelText("DDD da linha");
    await userEvent.type(input, "00");
    await userEvent.click(
      canvas.getByRole("button", { name: "Solicitar cotação da linha" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Informe um DDD válido.",
    );
    await userEvent.clear(input);
    await userEvent.type(input, "16");
    await userEvent.click(
      canvas.getByRole("button", { name: "Solicitar cotação da linha" }),
    );
    await expect(
      await canvas.findByText(/49,00 por mês.*20,00 de adesão/),
    ).toBeVisible();
    await expect(canvas.getByText(/Cotação versão 2/)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Aceitar cotação da linha" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Atualize para ver a cotação vigente.",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar solicitações" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Aceitar cotação da linha" }),
    );
    await expect(await canvas.findByText(/Aguardando operação/)).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const SomenteLeitura = meta.story({
  args: { editable: false },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () => HttpResponse.json([{ ...offer, setupCents: 0 }])),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Cotação disponível/)).toBeVisible();
    await expect(canvas.getByText(/49,00 por mês/)).toBeVisible();
    await expect(canvas.queryByText(/de adesão/)).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const ForaDoSimulador = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(route, () => new HttpResponse(null, { status: 404 })));
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.queryByText("Linha dedicada (simulação)")).toBeNull(),
    );
  },
});

export const EstoqueIndisponivel = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([{ ...offer, state: "stock_unavailable" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/DDD 16 · DDD indisponível no estoque/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const CompraRecusada = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([{ ...offer, state: "purchase_declined" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/DDD 16 · Compra simulada recusada/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const CompraEmAnalise = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([{ ...offer, state: "purchase_review" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/DDD 16 · Resultado da compra em análise/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const RegistroRecusado = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([{ ...offer, state: "registration_denied" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/DDD 16 · Registro do WhatsApp recusado/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const LiberacaoPendente = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([{ ...offer, state: "release_pending" }]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/DDD 16 · Aguardando confirmação da liberação/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Aceitar cotação da linha" }),
    ).toBeNull();
  },
});

export const SolicitacaoSemCotacao = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(route, () =>
        HttpResponse.json([
          {
            ...offer,
            state: "requested",
            monthlyCents: null,
            setupCents: null,
            expiresAt: null,
          },
        ]),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Aguardando cotação/)).toBeVisible();
    await expect(canvas.queryByText(/por mês/)).toBeNull();
  },
});
