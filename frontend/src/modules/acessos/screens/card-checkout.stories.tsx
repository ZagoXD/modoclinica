import { http, HttpResponse } from "msw";
import { useEffect } from "react";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { CardCheckout, type CardFormFactory } from "./card-checkout";
import { CardPayment } from "./card-payment";
import { Subscription } from "./subscription";

const meta = preview.meta({
  title: "Módulos/CardForm",
  component: CardCheckout,
});

const order = {
  name: "Clínica + Site",
  plan: "clinic",
  version: 2,
  addons: ["site"],
  amountCents: 19800,
};

const fakeCardForm: CardFormFactory = ({ form, callbacks, iframe, amount }) => {
  if (!iframe || amount !== "198.00")
    throw new Error("Configuração de cartão inválida");
  const node = document.getElementById(form.id) as HTMLFormElement;
  node.noValidate = true;
  node.addEventListener("submit", callbacks.onSubmit);
  queueMicrotask(() => callbacks.onFormMounted());
  return {
    getCardFormData: () => ({
      token: "fixture_token_approved",
      cardholderEmail: "buyer@testuser.com",
    }),
    unmount: () => node.removeEventListener("submit", callbacks.onSubmit),
  };
};

export const ConversaoComCartao = meta.story({
  args: {
    order: { ...order, live: true, convertCoupon: true },
    createCardForm: fakeCardForm,
  },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          convertCoupon: true,
          cardToken: "fixture_token_approved",
        });
        return HttpResponse.json({ state: "rejected" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Pagamento com cartão" }),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Confirmar assinatura" }),
    );
    await expect(await canvas.findByText("Pagamento recusado.")).toBeVisible();
  },
});

export const Enviado = meta.story({
  args: { order, createCardForm: fakeCardForm },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        const body = await request.json();
        expect(body).toEqual({
          id: expect.any(String),
          plan: "clinic",
          offerVersion: 2,
          addons: ["site"],
          payerEmail: "buyer@testuser.com",
          cardToken: "fixture_token_approved",
        });
        return HttpResponse.json({ state: "pending" });
      }),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 CardForm envia só o token e aguarda conciliação",
      async () => {
        const button = await canvas.findByRole("button", {
          name: "Confirmar assinatura de teste",
        });
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
        await expect(await canvas.findByRole("status")).toHaveTextContent(
          "Acompanhe a confirmação",
        );
        await expect(canvas.queryByRole("form")).not.toBeInTheDocument();
      },
    );
  },
});

export const Recusado = meta.story({
  args: { order, createCardForm: fakeCardForm },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({ state: "rejected" }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step("BIL-04 recusa permite usar outro cartão", async () => {
      const button = await canvas.findByRole("button", {
        name: "Confirmar assinatura de teste",
      });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
      await expect(await canvas.findByRole("alert")).toHaveTextContent(
        "Pagamento de teste recusado",
      );
      await userEvent.click(
        canvas.getByRole("button", { name: "Usar outro cartão" }),
      );
      await expect(
        await canvas.findByRole("form", {
          name: "Cartão da assinatura de teste",
        }),
      ).toBeVisible();
    });
  },
});

export const FalhaDeEnvio = meta.story({
  args: { order, createCardForm: fakeCardForm },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(
        "/api/v1/clinic/billing/checkout",
        () => new HttpResponse(null, { status: 503 }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 envio incerto orienta consultar a tentativa",
      async () => {
        const button = await canvas.findByRole("button", {
          name: "Confirmar assinatura de teste",
        });
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
        await expect(await canvas.findByRole("alert")).toHaveTextContent(
          "Confira o status da assinatura",
        );
        await expect(
          canvas.getByRole("link", { name: "Voltar para assinatura" }),
        ).toHaveAttribute("href", "/painel");
      },
    );
  },
});

export const Configuracao = meta.story({
  render: () => (
    <CardPayment plan="clinic" site PaymentScript={ScriptCarregado} />
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({ cardPublicKey: "fixture-public-key" }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [{ code: "clinic", name: "Clínica", monthlyBrl: 149 }],
          addons: [{ code: "site", monthlyCents: 4900, canCheckout: true }],
        }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 configura o cartão com o total do plano e Site",
      async () => {
        const button = await canvas.findByRole("button", {
          name: "Confirmar assinatura de teste",
        });
        await waitFor(() => expect(button).toBeEnabled());
        await expect(canvas.getByText(/Clínica \+ Site/)).toHaveTextContent(
          "198,00",
        );
      },
    );
  },
});

function ScriptCarregado({ onReady }: { onReady(): void }) {
  useEffect(() => {
    const previous = window.MercadoPago;
    window.MercadoPago = class {
      cardForm = fakeCardForm;
    };
    onReady();
    return () => {
      window.MercadoPago = previous;
    };
  }, [onReady]);
  return null;
}

export const ChaveAusente = meta.story({
  render: () => (
    <CardPayment plan="solo" site={false} PaymentScript={ScriptCarregado} />
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () => HttpResponse.json({})),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [{ code: "solo", name: "Solo", monthlyBrl: 79 }],
          addons: [],
        }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 oferece retorno quando o SDK não está habilitado",
      async () => {
        await expect(
          await canvas.findByText(/Formulário de cartão indisponível/),
        ).toBeVisible();
        await expect(canvas.queryByRole("form")).not.toBeInTheDocument();
      },
    );
  },
});

export const SelecionaOferta = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    const plan = {
      code: "clinic",
      name: "Clínica",
      monthlyBrl: 149,
      dentists: 3,
      units: 2,
      logins: 4,
    };
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          plan,
          state: { code: "active", canOperate: true, daysOverdue: 0 },
          cardPublicKey: "fixture-public-key",
          checkoutAvailable: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [
            { ...plan, code: "solo", name: "Solo", monthlyBrl: 79 },
            plan,
          ],
          addons: [
            {
              code: "site",
              name: "Site",
              monthlyCents: 4900,
              canCheckout: true,
            },
          ],
        }),
      ),
      http.get(
        "/api/v1/clinic/billing/checkout",
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 leva plano e Site à página de cartão do painel",
      async () => {
        const form = await canvas.findByRole("form", {
          name: "Iniciar teste de assinatura",
        });
        await userEvent.selectOptions(
          within(form).getByRole("combobox", { name: "Plano" }),
          "clinic",
        );
        await userEvent.click(
          canvas.getByRole("checkbox", { name: /Incluir Site/ }),
        );
        fireEvent.submit(form);
        await expect(
          canvas.getByRole("link", {
            name: "Continuar para pagamento com cartão",
          }),
        ).toHaveAttribute("href", "/acessos/cartao?plano=clinic&site=1");
      },
    );
  },
});

const fakeCorrectableCard: CardFormFactory = (options) => {
  let callbacks = 0;
  const handle = fakeCardForm(options);
  return {
    ...handle,
    getCardFormData: () => {
      callbacks += 1;
      if (callbacks === 1)
        options.callbacks.onError(new Error("cartão incompleto"));
      return callbacks === 1 ? {} : handle.getCardFormData();
    },
  };
};

export const CorrigeCartao = meta.story({
  args: { order, createCardForm: fakeCorrectableCard },
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({ state: "pending" }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 corrige validação local antes de gerar o token",
      async () => {
        const button = await canvas.findByRole("button", {
          name: "Confirmar assinatura de teste",
        });
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
        await expect(await canvas.findByRole("alert")).toHaveTextContent(
          "não conseguiu validar",
        );
        await userEvent.click(button);
        await expect(await canvas.findByRole("status")).toHaveTextContent(
          "Acompanhe a confirmação",
        );
      },
    );
  },
});

export const MontagemIndisponivel = meta.story({
  args: {
    order,
    createCardForm: ({ callbacks }) => {
      queueMicrotask(() =>
        callbacks.onFormMounted(new Error("campos indisponíveis")),
      );
      return { getCardFormData: () => ({}), unmount() {} };
    },
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 oferece nova montagem quando os campos não carregam",
      async () => {
        await expect(await canvas.findByRole("alert")).toHaveTextContent(
          "carregar os campos",
        );
        await userEvent.click(
          canvas.getByRole("button", { name: "Tentar carregar novamente" }),
        );
        await expect(await canvas.findByRole("alert")).toHaveTextContent(
          "carregar os campos",
        );
      },
    );
  },
});

function ScriptIndisponivel({ onError }: { onError(): void }) {
  useEffect(() => {
    onError();
  }, [onError]);
  return null;
}

export const SdkIndisponivel = meta.story({
  render: () => (
    <CardPayment plan="solo" site={false} PaymentScript={ScriptIndisponivel} />
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({ cardPublicKey: "fixture-public-key" }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [{ code: "solo", name: "Solo", monthlyBrl: 79 }],
          addons: [],
        }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step("BIL-04 mostra retorno ao painel se o SDK falhar", async () => {
      await expect(
        await canvas.findByText(/Formulário de cartão indisponível/),
      ).toBeVisible();
      await expect(
        canvas.getByRole("link", { name: "Voltar para assinatura" }),
      ).toHaveAttribute("href", "/painel");
    });
  },
});

export const ApiIndisponivel = meta.story({
  render: () => (
    <CardPayment plan="solo" site={false} PaymentScript={ScriptIndisponivel} />
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(
          { title: "Assinatura indisponível." },
          { status: 503 },
        ),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({ version: 2, plans: [], addons: [] }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 exibe a falha da API antes de abrir o cartão",
      async () => {
        await expect(await canvas.findByRole("alert")).toHaveTextContent(
          "Assinatura indisponível.",
        );
        await expect(canvas.queryByRole("form")).not.toBeInTheDocument();
      },
    );
  },
});

function ScriptSemAdaptador({ onReady }: { onReady(): void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

export const ScriptSemCardForm = meta.story({
  render: () => (
    <CardPayment plan="clinic" site PaymentScript={ScriptSemAdaptador} />
  ),
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({ cardPublicKey: "fixture-public-key" }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [{ code: "clinic", name: "Clínica", monthlyBrl: 149 }],
          addons: [{ code: "site", canCheckout: true, monthlyCents: 4900 }],
        }),
      ),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 lida com SDK carregado sem o adaptador de cartão",
      async () => {
        await expect(
          await canvas.findByText(/Formulário de cartão indisponível/),
        ).toBeVisible();
      },
    );
  },
});

const fakeDoubleSubmit: CardFormFactory = (options) =>
  fakeCardForm({
    ...options,
    callbacks: {
      ...options.callbacks,
      onSubmit(event) {
        options.callbacks.onSubmit(event);
        options.callbacks.onSubmit(event);
        options.callbacks.onError(new Error("aviso tardio do SDK"));
      },
    },
  });

export const Duplicidade = meta.story({
  args: { order, createCardForm: fakeDoubleSubmit },
  beforeEach: ({ msw }) => {
    let requests = 0;
    msw.use(
      http.post("/api/v1/clinic/billing/checkout", () => {
        requests += 1;
        return HttpResponse.json({
          state: requests === 1 ? "pending" : "rejected",
        });
      }),
    );
  },
  play: async ({ canvas, step }) => {
    await step(
      "BIL-04 ignora tentativa duplicada e falha tardia do SDK durante o envio",
      async () => {
        const button = await canvas.findByRole("button", {
          name: "Confirmar assinatura de teste",
        });
        await waitFor(() => expect(button).toBeEnabled());
        await userEvent.click(button);
        await expect(await canvas.findByRole("status")).toHaveTextContent(
          "Acompanhe a confirmação",
        );
        await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
      },
    );
  },
});
