import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Access } from "./access";
import { Subscription } from "./subscription";
import type { User } from "../model/users";

const meta = preview.meta({ title: "Módulos/Acessos" });
const reception: User = {
  id: "recepcao-qa",
  displayName: "Recepção QA",
  email: "recepcao@example.test",
  role: "reception",
  dentistId: null,
  active: true,
  pendingInvite: true,
  notesAccess: false,
};
const admin: User = {
  ...reception,
  id: "admin-qa",
  displayName: "Administração QA",
  role: "admin",
  email: "admin@example.test",
  pendingInvite: false,
};
const inactive: User = {
  ...reception,
  id: "inativo-qa",
  displayName: "Inativo QA",
  email: "inativo@example.test",
  pendingInvite: false,
  active: false,
};
const root = "/api/v1/clinic/users";
const subscription = {
  plan: {
    code: "solo",
    name: "Solo",
    monthlyBrl: 79,
    dentists: 1,
    units: 1,
    logins: 2,
  },
};

export const Administracao = meta.story({
  name: "ID-03 a ID-06 convite, reemissão, ativação e notas",
  render: () => (
    <>
      <Access writable />
      <Subscription allowed />
    </>
  ),
  beforeEach: ({ msw }) => {
    const users = [{ ...reception }, admin, inactive];
    msw.use(
      http.get(root, async () => {
        await delay(60);
        return HttpResponse.json(users);
      }),
      http.post(root + "/invite", async ({ request }) => {
        const input = (await request.json()) as Pick<User, "role" | "email"> & {
          name: string;
        };
        users.push({
          ...reception,
          id: "convidado-qa",
          email: input.email,
          displayName: input.name,
          role: input.role,
        });
        return HttpResponse.json({ id: "convidado-qa" }, { status: 201 });
      }),
      http.post(
        root + "/" + reception.id + "/reissue",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.put(root + "/" + reception.id + "/active", async ({ request }) => {
        users[0].active = ((await request.json()) as { value: boolean }).value;
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(
        root + "/" + reception.id + "/notes-access",
        async ({ request }) => {
          users[0].notesAccess = (
            (await request.json()) as { value: boolean }
          ).value;
          return new HttpResponse(null, { status: 204 });
        },
      ),
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: null,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/79,00/)).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: reception.displayName }),
    );
    const account = () =>
      within(canvas.getByRole("region", { name: reception.displayName }));
    await userEvent.click(
      account().getByRole("button", { name: "Reenviar convite" }),
    );
    await expect(
      await account().findByText("Operação concluída."),
    ).toBeVisible();
    await userEvent.click(
      account().getByRole("button", { name: "Conceder acesso a notas" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Revogar acesso a notas" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Conceder acesso a notas" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Revogar acesso a notas" }),
    ).toBeVisible();
    await userEvent.click(
      account().getByRole("button", { name: "Desativar acesso" }),
    );
    const reactivate = await canvas.findByRole("button", {
      name: "Reativar acesso",
    });
    await expect(
      account().queryByRole("button", { name: "Reenviar convite" }),
    ).toBeNull();
    await userEvent.click(reactivate);
    await expect(
      await canvas.findByRole("button", { name: "Reenviar convite" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: admin.displayName }),
    );
    await expect(
      canvas.queryByRole("button", { name: /acesso a notas/ }),
    ).toBeNull();
    await userEvent.type(
      canvas.getByLabelText("Nome do convidado"),
      "Convidado QA",
    );
    await userEvent.type(
      canvas.getByLabelText("E-mail do convidado"),
      "convite@example.test",
    );
    await userEvent.selectOptions(canvas.getByLabelText("Papel"), "reception");
    await userEvent.click(
      canvas.getByRole("button", { name: "Convidar usuário" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "Convidado QA" }),
    ).toBeVisible();
  },
});

export const Suspensao = meta.story({
  name: "CM-02 assinatura suspensa mostra dias em atraso e restringe mutações",
  render: () => (
    <>
      <Access writable={false} />
      <Subscription allowed />
    </>
  ),
  globals: { viewport: { value: "celular", isRotated: false }, theme: "dark" },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(root, () => HttpResponse.json([admin])),
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: "2026-03-01",
          state: {
            code: "suspended",
            canOperate: false,
            daysOverdue: 8,
            showNotice: true,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Dias em atraso na simulação: 8/),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: admin.displayName }),
    );
    await expect(
      canvas.queryByRole("button", { name: "Convidar usuário" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: "Desativar acesso" }),
    ).toBeNull();
  },
});

export const ResumoIndisponivel = meta.story({
  name: "CM-02 consulta de assinatura desligada pelo contexto",
  render: () => <Subscription allowed={false} />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Plano e assinatura simulada" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("status")).toBeNull();
  },
});

export const Carencia = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          overdueSince: "2026-03-01",
          state: {
            code: "grace",
            canOperate: true,
            daysOverdue: 2,
            showNotice: true,
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Em carência")).toBeVisible();
    await expect(
      canvas.getByText(/Dias em atraso na simulação: 2/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /pagar|checkout/i }),
    ).toBeNull();
  },
});

export const FalhaNaAssinaturaSimulada = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(
          { title: "Resumo da assinatura indisponível." },
          { status: 503 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Resumo da assinatura indisponível.",
    );
    await expect(canvas.queryByText(/Dias em atraso/)).toBeNull();
  },
});

export const CheckoutDeTeste = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let rejected = true;
    let attempt: object | undefined;
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
          checkoutAvailable: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({ version: 1, plans: [subscription.plan] }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        attempt
          ? HttpResponse.json(attempt)
          : new HttpResponse(null, { status: 204 }),
      ),
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        if (rejected) {
          rejected = false;
          return HttpResponse.json(
            { title: "Checkout temporariamente indisponível." },
            { status: 503 },
          );
        }
        const input = (await request.json()) as {
          id: string;
          payerEmail: string;
        };
        if (input.payerEmail !== "comprador@example.test") {
          return HttpResponse.json(
            { title: "Comprador de teste inválido." },
            { status: 400 },
          );
        }
        attempt = {
          id: input.id,
          plan: "solo",
          state: "pending",
          amountCents: 7900,
          checkoutUrl: "https://www.mercadopago.com.br/subscriptions/checkout",
        };
        return HttpResponse.json(attempt);
      }),
    );
  },
  play: async ({ canvas }) => {
    const buyer = await canvas.findByRole("textbox", {
      name: "E-mail do comprador de teste",
    });
    await userEvent.type(buyer, "comprador@example.test");
    const start = canvas.getByRole("button", {
      name: "Iniciar checkout de teste",
    });
    await userEvent.click(start);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Checkout temporariamente indisponível.",
    );
    await userEvent.click(start);
    await expect(
      await canvas.findByText("Aguardando confirmação de pagamento."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Abrir Mercado Pago" }),
    ).toHaveAttribute("href", expect.stringContaining("mercadopago.com.br"));
  },
});

export const DemonstracaoAteData = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          state: {
            code: "demonstration",
            canOperate: true,
            daysOverdue: 0,
            showNotice: true,
            demonstrationExpiresAt: "2026-12-06T15:00:00Z",
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Plano de demonstração" }),
    ).toBeVisible();
    await expect(canvas.getByText(/Sem cobrança. Acesso até/)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /checkout/i }),
    ).toBeNull();
  },
});

export const CheckoutEmRevisao = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let state = "review";
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
          checkoutAvailable: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", async () => {
        await delay(50);
        return HttpResponse.json({ version: 1, plans: [subscription.plan] });
      }),
      http.get("/api/v1/clinic/billing/checkout", () => {
        const result = {
          id: "fixture",
          plan: "solo",
          amountCents: 7900,
          state,
        };
        state = state === "review" ? "pending" : "approved";
        return HttpResponse.json(result);
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Checkout em verificação/),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar status" }),
    );
    await expect(
      await canvas.findByText(/Aguardando confirmação/),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: "Abrir Mercado Pago" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar status" }),
    );
    await expect(
      await canvas.findByText(/Pagamento de teste aprovado/),
    ).toBeVisible();
  },
});

export const CheckoutRecusado = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw, parameters }) => {
    let state =
      parameters.checkoutState === "cancelled" ? "cancelled" : "rejected";
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
          checkoutAvailable: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({ version: 1, plans: [subscription.plan] }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({
          id: "previous",
          plan: "solo",
          amountCents: 7900,
          state,
        }),
      ),
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        const input = (await request.json()) as { id: string };
        if (!input.id || input.id === "previous")
          return HttpResponse.json(
            { title: "Identificador já utilizado." },
            { status: 409 },
          );
        state = "pending";
        return HttpResponse.json({ id: input.id, state });
      }),
    );
  },
  play: async ({ canvas, parameters }) => {
    await expect(
      await canvas.findByText(
        parameters.checkoutState === "cancelled"
          ? /Assinatura de teste cancelada/
          : /Pagamento de teste recusado/,
      ),
    ).toBeVisible();
    await userEvent.type(
      canvas.getByRole("textbox", { name: "E-mail do comprador de teste" }),
      "test_payer@testuser.com",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Iniciar checkout de teste" }),
    );
    await expect(
      await canvas.findByText(/Aguardando confirmação/),
    ).toBeVisible();
  },
});

export const CheckoutCancelado = CheckoutRecusado.extend({
  parameters: { checkoutState: "cancelled" },
});

export const PropostaDeAdicionais = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    const site = {
      code: "site",
      name: "Site",
      monthlyCents: 4900,
      requiresQuote: false,
      whatsAppAllowance: null,
    };
    const number = {
      code: "dedicated_number",
      name: "Número dedicado",
      monthlyCents: null,
      requiresQuote: true,
      whatsAppAllowance: null,
    };
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
          checkoutAvailable: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 1,
          plans: [subscription.plan],
          addons: [site, number],
        }),
      ),
      http.get(
        "/api/v1/clinic/billing/checkout",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.post("/api/v1/clinic/billing/quote", async ({ request }) => {
        const input = (await request.json()) as {
          plan: string;
          offerVersion: number;
          addons: string[];
        };
        await delay(200);
        if (input.addons.includes("dedicated_number")) {
          return HttpResponse.json(
            { title: "Escolha uma franquia WhatsApp para incluir uma linha." },
            { status: 400 },
          );
        }
        const amount =
          input.offerVersion === 1 && input.addons.includes("site")
            ? 12800
            : 7900;
        return HttpResponse.json({
          offerVersion: 1,
          plan: input.plan,
          planMonthlyCents: 7900,
          quotedMonthlyCents: amount,
          addons: amount === 12800 ? [site] : [],
          canStartTestCheckout: amount === 7900,
        });
      }),
    );
  },
  play: async ({ canvas }) => {
    const form = within(
      await canvas.findByRole("form", { name: "Proposta de adicionais" }),
    );
    const site = form.getByRole("checkbox", { name: /^Site/ });
    const number = form.getByRole("checkbox", {
      name: /Número dedicado.*sob cotação/,
    });
    const calculate = form.getByRole("button", { name: "Calcular proposta" });
    await userEvent.click(site);
    await userEvent.click(number);
    await userEvent.click(calculate);
    await expect(calculate).toHaveAttribute("aria-busy", "true");
    await expect(await form.findByRole("alert")).toHaveTextContent(
      "Escolha uma franquia WhatsApp",
    );
    await userEvent.click(number);
    await userEvent.click(calculate);
    await expect(
      await form.findByText(/128,00 por mês. Proposta sem cobrança/),
    ).toBeVisible();
    await expect(form.queryByRole("alert")).toBeNull();
    await userEvent.click(site);
    await expect(form.queryByText(/128,00 por mês/)).toBeNull();
  },
});
