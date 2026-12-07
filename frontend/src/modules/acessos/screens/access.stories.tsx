import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";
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
        await expect(input).toEqual({
          name: "Convidado QA",
          email: "convite@example.test",
          role: "reception",
        });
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
    // O convite abre em um modal e fecha ao concluir.
    const opener = canvas.getByRole("button", { name: "Convidar usuário" });
    await userEvent.click(opener);
    const invite = within(
      await canvas.findByRole("dialog", { name: "Convidar usuário" }),
    );
    await userEvent.type(
      invite.getByLabelText("Nome do convidado"),
      "Convidado QA",
    );
    await userEvent.type(
      invite.getByLabelText("E-mail do convidado"),
      "convite@example.test",
    );
    await userEvent.click(invite.getByRole("combobox", { name: "Papel" }));
    await userEvent.click(
      await invite.findByRole("option", { name: "Recepção" }),
    );
    await userEvent.click(
      invite.getByRole("button", { name: "Enviar convite" }),
    );
    await expect(
      await within(document.body).findByText("Convite enviado."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: "Convidar usuário" }),
      ).toBeNull(),
    );
    await expect(
      await canvas.findByRole("button", { name: "Convidado QA" }),
    ).toBeVisible();
    // Reaberto, o convite começa limpo; fechar sem preencher não pede confirmação.
    await userEvent.click(opener);
    const again = within(
      await canvas.findByRole("dialog", { name: "Convidar usuário" }),
    );
    await expect(again.getByLabelText("Nome do convidado")).toHaveValue("");
    await userEvent.click(again.getByRole("button", { name: "Fechar" }));
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: "Convidar usuário" }),
      ).toBeNull(),
    );
    await expect(
      canvas.queryByRole("alertdialog", { name: "Sair sem salvar?" }),
    ).toBeNull();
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
    await expect(
      await canvas.findByRole("alert", {}, { timeout: 4000 }),
    ).toHaveTextContent("Checkout temporariamente indisponível.");
    await userEvent.click(start);
    await expect(
      await canvas.findByText("Aguardando confirmação de pagamento."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Abrir Mercado Pago" }),
    ).toHaveAttribute("href", expect.stringContaining("mercadopago.com.br"));
  },
});

export const ContratacaoDeSiteEmTeste = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let checkout: object | undefined;
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(historySubscription),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [
            subscription.plan,
            {
              ...subscription.plan,
              code: "clinic",
              name: "Clínica",
              monthlyBrl: 149,
            },
          ],
          addons: [
            {
              code: "site",
              name: "Site",
              monthlyCents: 4900,
              canCheckout: true,
            },
            {
              code: "whatsapp_300",
              name: "WhatsApp 300",
              monthlyCents: 5900,
              canCheckout: false,
            },
          ],
        }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        checkout
          ? HttpResponse.json(checkout)
          : new HttpResponse(null, { status: 204 }),
      ),
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        const input = (await request.json()) as {
          id: string;
          offerVersion: number;
          plan: string;
          addons: string[];
        };
        if (
          input.offerVersion !== 2 ||
          input.plan !== "clinic" ||
          input.addons.join() !== "site"
        ) {
          return HttpResponse.json(
            { title: "A oferta recebida diverge do aceite." },
            { status: 409 },
          );
        }
        checkout = {
          id: input.id,
          plan: input.plan,
          state: "pending",
          amountCents: 19800,
          siteMonthlyCents: 4900,
        };
        return HttpResponse.json(checkout);
      }),
    );
  },
  play: async ({ canvas }) => {
    const checkout = within(
      await canvas.findByRole("form", { name: "Iniciar teste de assinatura" }),
    );
    await expect(
      checkout.getByText(/Total mensal de teste R\$\s?79,00/),
    ).toBeVisible();
    await userEvent.selectOptions(
      checkout.getByRole("combobox", { name: "Plano" }),
      "clinic",
    );
    await expect(
      checkout.getByText(/Total mensal de teste R\$\s?149,00/),
    ).toBeVisible();
    await userEvent.click(
      checkout.getByRole("checkbox", { name: /Incluir Site/ }),
    );
    await expect(
      checkout.getByText(/Total mensal de teste R\$\s?198,00/),
    ).toBeVisible();
    await expect(
      checkout.queryByRole("checkbox", { name: /WhatsApp/ }),
    ).toBeNull();
    await userEvent.type(
      checkout.getByRole("textbox", { name: "E-mail do comprador de teste" }),
      "buyer@testuser.com",
    );
    await userEvent.click(
      checkout.getByRole("button", { name: "Iniciar checkout de teste" }),
    );
    await expect(
      await canvas.findByText(/Total de teste R\$\s?198,00/),
    ).toBeVisible();
    await expect(
      await canvas.findByText("Aguardando confirmação de pagamento."),
    ).toBeVisible();
  },
});

export const CancelamentoSolicitadoNoPainel = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let state = "approved";
    let cancellationState: string | undefined;
    let requests = 0;
    let reads = 0;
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
      http.get("/api/v1/clinic/billing/checkout", () => {
        if (cancellationState === "pending" && ++reads === 2) {
          cancellationState = requests === 2 ? "review" : "cancelled";
          if (cancellationState === "cancelled") state = "cancelled";
        }
        return HttpResponse.json({
          id: "cancelamento-teste",
          plan: "solo",
          amountCents: 7900,
          state,
          cancellationState,
          canCancel:
            cancellationState === undefined || cancellationState === "review",
        });
      }),
      http.post(
        "/api/v1/clinic/billing/checkouts/cancelamento-teste/cancel",
        () => {
          requests += 1;
          if (requests === 1) {
            return HttpResponse.json(
              { title: "Cancelamento temporariamente indisponível." },
              { status: 503 },
            );
          }
          reads = 0;
          cancellationState = "pending";
          return HttpResponse.json(
            { checkoutId: "cancelamento-teste", state: "pending" },
            { status: 202 },
          );
        },
      ),
    );
  },
  play: async ({ canvas }) => {
    const firstRequest = await canvas.findByRole("button", {
      name: "Cancelar renovação",
    });
    await userEvent.click(firstRequest);
    await expect(
      canvas.getByText(/O período já pago é preservado/),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Voltar" }));
    await userEvent.click(
      canvas.getByRole("button", { name: "Cancelar renovação" }),
    );
    const confirm = canvas.getByRole("button", {
      name: "Confirmar cancelamento",
    });
    await userEvent.click(confirm);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cancelamento temporariamente indisponível.",
    );
    await userEvent.click(confirm);
    await expect(
      await canvas.findByText(
        "Cancelamento aguardando confirmação do Mercado Pago.",
      ),
    ).toHaveAttribute("role", "status");
    await expect(
      canvas.getByText("Pagamento de teste aprovado."),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar status" }),
    );
    await expect(
      await canvas.findByText(
        "Cancelamento em revisão. A renovação ainda pode estar ativa.",
      ),
    ).toHaveAttribute("role", "status");
    await userEvent.click(
      canvas.getByRole("button", { name: "Solicitar nova verificação" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Confirmar cancelamento" }),
    );
    await expect(
      await canvas.findByText(
        "Cancelamento aguardando confirmação do Mercado Pago.",
      ),
    ).toHaveAttribute("role", "status");
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar status" }),
    );
    await expect(
      await canvas.findByText("Assinatura de teste cancelada no Mercado Pago."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Iniciar checkout de teste" }),
    ).toBeVisible();
  },
});

const historySubscription = {
  ...subscription,
  checkoutAvailable: true,
  state: {
    code: "active",
    canOperate: true,
    daysOverdue: 0,
    showNotice: false,
  },
};

export const HistoricoDeFaturamento = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let secondPageUnavailable = true;
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(historySubscription),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({ version: 1, plans: [subscription.plan] }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({
          id: "historico-teste",
          plan: "solo",
          amountCents: 7900,
          state: "approved",
          canManagePayment: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/history", ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page"));
        if (page === 2 && secondPageUnavailable) {
          secondPageUnavailable = false;
          return HttpResponse.json(
            { title: "Histórico temporariamente indisponível." },
            { status: 503 },
          );
        }
        return HttpResponse.json({
          page,
          hasMore: page === 1,
          entries: [
            {
              checkoutId: "historico-teste",
              competence: page === 1 ? "2026-12" : "2026-11",
              plan: page === 1 ? "solo" : "clinic",
              amountCents: page === 1 ? 12800 : 14900,
              siteMonthlyCents: page === 1 ? 4900 : undefined,
              approvedAt: "2026-12-01T12:00:00Z",
              source: page === 1 ? "mercado_pago_test" : "simulator",
            },
          ],
        });
      }),
    );
  },
  play: async ({ canvas }) => {
    const link = await canvas.findByRole("link", {
      name: "Abrir conta do Mercado Pago",
    });
    await expect(link).toHaveAttribute(
      "href",
      "https://www.mercadopago.com.br/",
    );
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(
      canvas.getByText(/Confira o resultado no Mercado Pago/),
    ).toBeVisible();
    const toggle = canvas.getByRole("button", {
      name: "Histórico de pagamentos de teste",
    });
    await userEvent.click(toggle);
    const table = within(
      await canvas.findByRole("table", {
        name: "Pagamentos confirmados em teste",
      }),
    );
    await expect(await table.findByText("12/2026")).toBeVisible();
    await expect(table.getByText("Mercado Pago Teste")).toBeVisible();
    await expect(table.getByText(/Site R\$\s?49,00/)).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Página anterior" }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Próxima página" }),
    );
    await expect(
      await table.findByText("Histórico temporariamente indisponível."),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Tentar novamente" }),
    );
    await expect(await table.findByText("11/2026")).toBeVisible();
    await expect(table.getByText("Simulador local")).toBeVisible();
    await expect(table.getByRole("cell", { name: "Clínica" })).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Próxima página" }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Página anterior" }),
    );
    await expect(await table.findByText("12/2026")).toBeVisible();
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByRole("table")).toBeNull();
  },
});

export const HistoricoDeFaturamentoVazio = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json(historySubscription),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({ version: 1, plans: [subscription.plan] }),
      ),
      http.get(
        "/api/v1/clinic/billing/checkout",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.get("/api/v1/clinic/billing/history", () =>
        HttpResponse.json({ page: 1, hasMore: false, entries: [] }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Histórico de pagamentos de teste",
      }),
    );
    await expect(
      await canvas.findByText("Nenhum pagamento de teste confirmado."),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: "Abrir conta do Mercado Pago" }),
    ).toBeNull();
    await expect(canvas.queryByRole("navigation")).toBeNull();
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

export const CupomPodeContratarPeloPainel = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let checkout = false;
    let paid = false;
    let polls = 0;
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          checkoutAvailable: true,
          state: {
            code: paid ? "active" : "demonstration",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
            ...(paid ? {} : { accessCoupon: "CORTESIA30" }),
          },
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [{ ...subscription.plan, code: "solo" }],
        }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () => {
        paid = checkout && ++polls > 1;
        return checkout
          ? HttpResponse.json({
              id: "synthetic",
              state: paid ? "approved" : "pending",
              plan: "solo",
              amountCents: 7900,
            })
          : new HttpResponse(null, { status: 204 });
      }),
      http.post("/api/v1/clinic/billing/checkout", async ({ request }) => {
        await expect(await request.json()).toMatchObject({
          convertCoupon: true,
          offerVersion: 2,
        });
        checkout = true;
        return HttpResponse.json({ state: "pending" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", {
        name: "E-mail do comprador de teste",
      }),
      "buyer@testuser.com",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Iniciar checkout de teste" }),
    );
    await expect(
      await canvas.findByText("Aguardando confirmação de pagamento."),
    ).toBeVisible();
    await expect(canvas.getByText("Cupom ativo")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Atualizar status" }),
    );
    await expect(
      await canvas.findByText("Pagamento de teste aprovado."),
    ).toBeVisible();
  },
});

export const UpgradePreservaContrato = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          ...subscription,
          checkoutAvailable: true,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [
            { ...subscription.plan, code: "solo" },
            {
              ...subscription.plan,
              code: "clinic",
              name: "Clínica",
              monthlyBrl: 149,
            },
          ],
        }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({
          id: "checkout-atual",
          plan: "solo",
          state: "approved",
          amountCents: 7900,
          canManagePayment: true,
        }),
      ),
      http.post("/api/v1/clinic/billing/plan-upgrade", async ({ request }) => {
        await expect(await request.json()).toEqual({
          checkoutId: "checkout-atual",
          offerVersion: 2,
        });
        if (++attempts === 1)
          return HttpResponse.json(
            { title: "Operação indisponível." },
            { status: 503 },
          );
        return HttpResponse.json({
          state: attempts === 2 ? "review" : "scheduled",
        });
      }),
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Fazer upgrade para Clínica" }),
    );
    await expect(canvas.getByText(/Plano Clínica por/)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Confirmar upgrade" }),
    );
    await expect(
      await canvas.findByText("Operação indisponível."),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Confirmar upgrade" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "Verificar upgrade" }),
    );
    await expect(
      await canvas.findByText(
        "Upgrade agendado para o próximo pagamento confirmado.",
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /^Voltar$/ }));
    await expect(
      canvas.getByRole("button", { name: "Fazer upgrade para Clínica" }),
    ).toBeVisible();
  },
});

export const AdicionaSiteEAcessaHistorico = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    const plan = {
      ...subscription.plan,
      code: "clinic",
      name: "Clínica",
      monthlyBrl: 149,
    };
    msw.use(
      http.get("/api/v1/clinic/subscription", () =>
        HttpResponse.json({
          plan,
          checkoutAvailable: true,
          liveCheckout: true,
          state: {
            code: "active",
            canOperate: true,
            daysOverdue: 0,
            showNotice: false,
          },
        }),
      ),
      http.get("/api/v1/clinic/billing/offers", () =>
        HttpResponse.json({
          version: 2,
          plans: [plan],
          addons: [
            {
              code: "site",
              name: "Site",
              canCheckout: true,
              monthlyCents: 4900,
            },
          ],
        }),
      ),
      http.get("/api/v1/clinic/billing/checkout", () =>
        HttpResponse.json({
          id: "live-clinic",
          plan: "clinic",
          state: "approved",
          amountCents: 14900,
          canManagePayment: true,
        }),
      ),
      http.get("/api/v1/clinic/billing/history", () =>
        HttpResponse.json({
          page: 1,
          hasMore: false,
          entries: [
            {
              checkoutId: "live-clinic",
              plan: "clinic",
              amountCents: 14900,
              source: "mercado_pago",
              competence: "2026-12",
              approvedAt: "2026-12-05T18:10:00Z",
            },
          ],
        }),
      ),
      http.post("/api/v1/clinic/billing/plan-upgrade", async ({ request }) => {
        await expect(await request.json()).toEqual({
          checkoutId: "live-clinic",
          includeSite: true,
          offerVersion: 2,
        });
        return HttpResponse.json({ state: "scheduled" });
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Pagamento aprovado.")).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Incluir adicional Site" }),
    );
    await expect(canvas.getByText(/Plano Clínica \+ Site/)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Confirmar upgrade" }),
    );
    await expect(await canvas.findByText(/Upgrade agendado/)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Histórico de pagamentos" }),
    );
    await expect(
      await canvas.findByRole("cell", { name: "Mercado Pago" }),
    ).toBeVisible();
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

export const PerfilFiscal = meta.story({
  render: () => <Subscription allowed />,
  beforeEach: ({ msw }) => {
    let firstRead = true;
    let fiscalProfile: Record<string, string> | undefined;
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
          addons: [],
        }),
      ),
      http.get(
        "/api/v1/clinic/billing/checkout",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.get("/api/v1/clinic/billing/profile", () => {
        if (firstRead) {
          firstRead = false;
          return HttpResponse.json(
            { title: "Perfil fiscal temporariamente indisponível." },
            { status: 503 },
          );
        }
        return fiscalProfile
          ? HttpResponse.json(fiscalProfile)
          : new HttpResponse(null, { status: 204 });
      }),
      http.put("/api/v1/clinic/billing/profile", async ({ request }) => {
        const entered = (await request.json()) as Record<string, string>;
        await delay(200);
        if (
          entered.documentType !== "cnpj" ||
          entered.taxId !== "12.ABC.345/01DE-35"
        ) {
          return HttpResponse.json(
            { title: "Informe um CNPJ válido." },
            { status: 400 },
          );
        }
        fiscalProfile = { ...entered, taxId: "12ABC34501DE35" };
        return HttpResponse.json(fiscalProfile);
      }),
    );
  },
  play: async ({ canvas }) => {
    const toggle = await canvas.findByRole("button", { name: "Dados fiscais" });
    await userEvent.click(toggle);
    const section = within(
      await canvas.findByRole("region", { name: "Dados fiscais da clínica" }),
    );
    await expect(await section.findByRole("alert")).toHaveTextContent(
      "Perfil fiscal temporariamente indisponível.",
    );
    await userEvent.click(
      section.getByRole("button", { name: "Tentar carregar novamente" }),
    );
    await userEvent.type(
      await section.findByLabelText("Nome fiscal"),
      "Clínica Sintética",
    );
    await userEvent.type(
      section.getByLabelText("E-mail fiscal"),
      "fiscal@clinic.example.test",
    );
    const number = section.getByLabelText("Número do documento");
    await userEvent.type(number, "123");
    const save = section.getByRole("button", { name: "Salvar dados fiscais" });
    await userEvent.click(save);
    await expect(save).toHaveAttribute("aria-busy", "true");
    await expect(await section.findByRole("alert")).toHaveTextContent(
      "Informe um CNPJ válido.",
    );
    await userEvent.clear(number);
    await userEvent.type(number, "12.ABC.345/01DE-35");
    await userEvent.click(save);
    await expect(await section.findByRole("status")).toHaveTextContent(
      "Dados fiscais salvos.",
    );
    await expect(
      await section.findByLabelText("Número do documento"),
    ).toHaveValue("12ABC34501DE35");
    await userEvent.click(toggle);
    await expect(
      canvas.queryByRole("region", { name: "Dados fiscais da clínica" }),
    ).toBeNull();
  },
});

export const CortesiaAtiva = meta.story({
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
            showNotice: false,
            accessCoupon: "CORTESIA30",
            demonstrationExpiresAt: "2027-01-05T15:00:00Z",
          },
        }),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", {
        name: /^Plano e assinatura$/,
      }),
    ).toBeVisible();
    await expect(canvas.getByText("Cupom ativo")).toBeVisible();
    await expect(
      canvas.getByText(/Cortesia de 30 dias. Acesso até/),
    ).toBeVisible();
  },
});
