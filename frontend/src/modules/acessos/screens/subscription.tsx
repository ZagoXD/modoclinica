"use client";

import { type FormEvent, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  type Column,
  DataTable,
  Fault,
  Field,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";
import { useSubscription } from "../api/access";
import { dateTime, money, statuses } from "@/shared/lib";

export function Subscription({ allowed }: { allowed: boolean }) {
  const subscription = useSubscription(allowed);
  const [showBillingProfile, setShowBillingProfile] = useState(false);
  const [showBillingHistory, setShowBillingHistory] = useState(false);
  return (
    <Card
      title={
        subscription.data?.state.accessCoupon || subscription.data?.liveCheckout
          ? "Plano e assinatura"
          : subscription.data?.state.code === "demonstration"
            ? "Plano de demonstração"
            : "Plano e assinatura simulada"
      }
    >
      {subscription.pending ? <SkeletonText /> : null}
      <Fault error={subscription.error} />
      {subscription.data ? (
        <>
          <p>
            {subscription.data.plan.name} ·{" "}
            {money(subscription.data.plan.monthlyBrl)} por mês ·{" "}
            <Badge
              tone={subscription.data.state.canOperate ? "info" : "warning"}
            >
              {subscription.data.state.accessCoupon &&
              subscription.data.state.canOperate
                ? "Cupom ativo"
                : statuses[subscription.data.state.code]}
            </Badge>
          </p>
          {subscription.data.state.demonstrationExpiresAt ? (
            <p>
              {subscription.data.state.accessCoupon
                ? "Cortesia de 30 dias. "
                : "Sem cobrança. "}
              Acesso até{" "}
              {dateTime(
                subscription.data.state.demonstrationExpiresAt,
                "America/Sao_Paulo",
              )}
              .
            </p>
          ) : null}
          <p>
            {subscription.data.plan.dentists} dentistas ·{" "}
            {subscription.data.plan.units} unidades ·{" "}
            {subscription.data.plan.logins} acessos
          </p>
          {subscription.data.state.daysOverdue > 0 ? (
            <p>
              Dias em atraso na simulação: {subscription.data.state.daysOverdue}
              .
            </p>
          ) : null}
          {subscription.data.checkoutAvailable ? (
            <>
              <Button
                variant="secondary"
                aria-expanded={showBillingProfile}
                onClick={() => setShowBillingProfile((show) => !show)}
              >
                Dados fiscais
              </Button>
              {showBillingProfile ? <BillingProfileForm /> : null}
              <TestCheckout
                cardForm={Boolean(subscription.data.cardPublicKey)}
                convertCoupon={Boolean(subscription.data.state.accessCoupon)}
                live={Boolean(subscription.data.liveCheckout)}
                onRefresh={subscription.reload}
              />
              <Button
                variant="secondary"
                aria-expanded={showBillingHistory}
                onClick={() => setShowBillingHistory((show) => !show)}
              >
                {subscription.data.liveCheckout
                  ? "Histórico de pagamentos"
                  : "Histórico de pagamentos de teste"}
              </Button>
              {showBillingHistory ? (
                <BillingHistory
                  live={Boolean(subscription.data.liveCheckout)}
                />
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

const checkoutRoute = "/clinic/billing/checkout";
const billingProfileRoute = "/clinic/billing/profile";
const checkoutCopy = {
  production: {
    title: "Checkout da assinatura",
    form: "Contratar assinatura",
    total: "Total",
    totalMonthly: "Total mensal",
    paid: "Pagamento aprovado.",
    rejected: "Pagamento recusado.",
    cancelled: "Assinatura cancelada no Mercado Pago.",
    buyer: "a conta do comprador.",
    buyerLabel: "E-mail do comprador",
    start: "Contratar assinatura",
  },
  test: {
    title: "Checkout de teste",
    form: "Iniciar teste de assinatura",
    total: "Total de teste",
    totalMonthly: "Total mensal de teste",
    paid: "Pagamento de teste aprovado.",
    rejected: "Pagamento de teste recusado.",
    cancelled: "Assinatura de teste cancelada no Mercado Pago.",
    buyer: "a conta de comprador de teste.",
    buyerLabel: "E-mail do comprador de teste",
    start: "Iniciar checkout de teste",
  },
};

const paymentSource = {
  simulator: "Simulador local",
  mercado_pago: "Mercado Pago",
  mercado_pago_test: "Mercado Pago Teste",
};

const historyColumns: Column<ApiSchema<"BillingHistoryEntry">>[] = [
  {
    key: "competence",
    header: "Competência",
    cell: ({ competence }) => competence.split("-").reverse().join("/"),
  },
  {
    key: "plan",
    header: "Plano",
    cell: ({ plan }) => (plan === "solo" ? "Solo" : "Clínica"),
  },
  {
    key: "amount",
    header: "Valor de teste",
    align: "end",
    cell: ({ amountCents, siteMonthlyCents }) => (
      <>
        {money(amountCents / 100)}
        {siteMonthlyCents ? (
          <small> · Site {money(siteMonthlyCents / 100)}</small>
        ) : null}
      </>
    ),
  },
  {
    key: "approved",
    header: "Confirmado em",
    cell: ({ approvedAt }) => dateTime(approvedAt, "America/Sao_Paulo"),
  },
  {
    key: "source",
    header: "Origem",
    cell: ({ source }) => paymentSource[source as keyof typeof paymentSource],
  },
];

function BillingHistory({ live }: { live: boolean }) {
  const [page, setPage] = useState(1);
  const history = useResource<ApiSchema<"BillingHistoryPage">>(
    `/clinic/billing/history?page=${page}`,
  );

  return (
    <section aria-label="Histórico de faturamento">
      <DataTable
        caption={
          live ? "Pagamentos confirmados" : "Pagamentos confirmados em teste"
        }
        columns={historyColumns}
        rows={history.data?.entries}
        rowKey={({ checkoutId, competence }) => `${checkoutId}:${competence}`}
        loading={history.pending}
        error={history.error}
        empty={
          live
            ? "Nenhum pagamento confirmado."
            : "Nenhum pagamento de teste confirmado."
        }
      />
      {history.error ? (
        <Button variant="secondary" onClick={history.reload}>
          Tentar novamente
        </Button>
      ) : null}
      {page > 1 || history.data?.hasMore ? (
        <nav aria-label="Páginas do histórico de pagamentos">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Página anterior
          </Button>
          <Button
            variant="secondary"
            disabled={!history.data?.hasMore}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima página
          </Button>
        </nav>
      ) : null}
    </section>
  );
}

function BillingProfileForm() {
  const profile = useResource<ApiSchema<"BillingProfile">>(billingProfileRoute);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<Error>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setSaved(false);
    setSaving(true);
    try {
      await api(
        billingProfileRoute,
        "PUT",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      profile.reload();
      setSaved(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error("Dados fiscais indisponíveis."),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Dados fiscais da clínica">
      <Fault error={error ?? profile.error} />
      {profile.pending ? <SkeletonText /> : null}
      {profile.error ? (
        <Button variant="secondary" onClick={profile.reload}>
          Tentar carregar novamente
        </Button>
      ) : null}
      {!profile.pending && !profile.error ? (
        <form aria-label="Perfil fiscal" onSubmit={save}>
          <Field label="Nome fiscal" required>
            {(control) => (
              <Input
                {...control}
                name="legalName"
                defaultValue={profile.data?.legalName}
              />
            )}
          </Field>
          <Field label="E-mail fiscal" required>
            {(control) => (
              <Input
                {...control}
                name="billingEmail"
                type="email"
                defaultValue={profile.data?.billingEmail}
              />
            )}
          </Field>
          <Field label="Tipo de documento" required>
            {(control) => (
              <Select
                {...control}
                name="documentType"
                defaultValue={profile.data?.documentType}
              >
                <option value="cnpj">CNPJ</option>
                <option value="cpf">CPF</option>
              </Select>
            )}
          </Field>
          <Field label="Número do documento" required>
            {(control) => (
              <Input
                {...control}
                name="taxId"
                defaultValue={profile.data?.taxId}
              />
            )}
          </Field>
          <Button type="submit" loading={saving}>
            Salvar dados fiscais
          </Button>
        </form>
      ) : null}
      {saved ? <p role="status">Dados fiscais salvos.</p> : null}
    </section>
  );
}

function TestCheckout({
  cardForm,
  convertCoupon,
  live,
  onRefresh,
}: {
  cardForm: boolean;
  convertCoupon: boolean;
  live: boolean;
  onRefresh(): void;
}) {
  const offers = useResource<ApiSchema<"CheckoutOffers">>(
    "/clinic/billing/offers",
  );
  const checkout = useResource<ApiSchema<"CheckoutView">>(checkoutRoute);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  const [confirmUpgrade, setConfirmUpgrade] = useState(false);
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeSite, setUpgradeSite] = useState(false);
  const [upgrade, setUpgrade] = useState<ApiSchema<"PlanUpgradeView">>();
  const [cancelling, setCancelling] = useState(false);
  const [planCode, setPlanCode] = useState("solo");
  const [includeSite, setIncludeSite] = useState(false);
  const [attemptId] = useState(() => globalThis.crypto.randomUUID());
  const current = checkout.data;
  const selectedPlan = offers.data?.plans.find(
    (plan) => plan.code === planCode,
  );
  const siteAddon = offers.data?.addons?.find((item) => item.canCheckout);
  const siteMonthly = (siteAddon?.monthlyCents ?? 0) / 100;
  const higherPlan = offers.data?.plans.find((plan) => plan.code === "clinic");
  const canUpgradePlan = current?.plan === "solo" && Boolean(higherPlan);
  const canAddSite = Boolean(siteAddon && !current?.siteMonthlyCents);
  const upgradeIncludesSite = upgradeSite || !canUpgradePlan;
  const copy = live ? checkoutCopy.production : checkoutCopy.test;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cardForm || !offers.data) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await api(checkoutRoute, "POST", {
        id: current ? globalThis.crypto.randomUUID() : attemptId,
        plan: data.get("plan"),
        payerEmail: data.get("payerEmail"),
        offerVersion: offers.data.version,
        addons: data.getAll("addons"),
        ...(convertCoupon ? { convertCoupon: true } : {}),
      });
      checkout.reload();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause : new Error("Checkout indisponível."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function upgradePlan(checkoutId: string) {
    if (!offers.data) return;
    setError(undefined);
    setUpgradeBusy(true);
    try {
      setUpgrade(
        await api<ApiSchema<"PlanUpgradeView">>(
          "/clinic/billing/plan-upgrade",
          "POST",
          {
            checkoutId,
            offerVersion: offers.data.version,
            ...(upgradeIncludesSite ? { includeSite: true } : {}),
          },
        ),
      );
      checkout.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setUpgradeBusy(false);
    }
  }

  async function cancelCheckout(checkoutId: string) {
    setError(undefined);
    setCancelling(true);
    try {
      await api(`/clinic/billing/checkouts/${checkoutId}/cancel`, "POST");
      setConfirmCancellation(false);
      checkout.reload();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause
          : new Error("Não foi possível solicitar o cancelamento."),
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section aria-label={copy.title}>
      <h3>{copy.title}</h3>
      <Fault error={error ?? checkout.error ?? offers.error} />
      {offers.data?.addons?.length ? <AddonQuote offers={offers.data} /> : null}
      {checkout.pending || offers.pending ? <SkeletonText /> : null}
      {current?.siteMonthlyCents ? (
        <p>
          {copy.total} {money(current.amountCents / 100)}
          /mês, incluindo Site por {money(current.siteMonthlyCents / 100)}/mês.
        </p>
      ) : null}
      {current?.state === "approved" ? <p>{copy.paid}</p> : null}
      {current?.canManagePayment &&
      higherPlan &&
      (canUpgradePlan || canAddSite) ? (
        <section aria-label="Upgrade de assinatura">
          {confirmUpgrade ? (
            <>
              <p>
                Plano Clínica{upgradeIncludesSite ? " + Site" : ""} por{" "}
                {money(
                  higherPlan.monthlyBrl +
                    (current.siteMonthlyCents ?? 0) / 100 +
                    (upgradeIncludesSite ? siteMonthly : 0),
                )}{" "}
                por mês. A mudança vale após a confirmação do pagamento no novo
                valor.
              </p>
              {canAddSite && canUpgradePlan && !upgrade ? (
                <Checkbox
                  label="Incluir o adicional Site"
                  checked={upgradeSite}
                  onChange={(event) => setUpgradeSite(event.target.checked)}
                />
              ) : null}
              {upgrade?.state === "scheduled" ? (
                <p role="status">
                  Upgrade agendado para o próximo pagamento confirmado.
                </p>
              ) : (
                <Button
                  loading={upgradeBusy}
                  onClick={() => void upgradePlan(current.id)}
                >
                  {upgrade?.state === "review"
                    ? "Verificar upgrade"
                    : "Confirmar upgrade"}
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => setConfirmUpgrade(false)}
              >
                Voltar
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setConfirmUpgrade(true)}>
              {canUpgradePlan
                ? "Fazer upgrade para Clínica"
                : "Incluir adicional Site"}
            </Button>
          )}
        </section>
      ) : null}
      {current?.canManagePayment ? (
        <section aria-label="Meio de pagamento da assinatura">
          <p>
            No Mercado Pago, entre com {copy.buyer} Em Assinaturas, abra o Modo
            Clínica e escolha Meio de pagamento → Alterar. Confira o resultado
            no Mercado Pago.
          </p>
          <a
            className="btn btn-secondary"
            href="https://www.mercadopago.com.br/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir conta do Mercado Pago
          </a>
        </section>
      ) : null}
      {current?.state === "rejected" ? <p>{copy.rejected}</p> : null}
      {current?.state === "cancelled" ? <p>{copy.cancelled}</p> : null}
      {current?.state === "pending" ? (
        <>
          <p>Aguardando confirmação de pagamento.</p>
          {current.checkoutUrl && !current.cancellationState ? (
            <a className="btn btn-primary" href={current.checkoutUrl}>
              Abrir Mercado Pago
            </a>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => {
              checkout.reload();
              if (convertCoupon) onRefresh();
            }}
          >
            Atualizar status
          </Button>
        </>
      ) : null}
      {current?.state === "review" || current?.state === "creating" ? (
        <>
          <p>
            Checkout em verificação. Atualize o status antes de tentar de novo.
          </p>
          <Button variant="secondary" onClick={checkout.reload}>
            Atualizar status
          </Button>
        </>
      ) : null}
      {current?.cancellationState === "pending" ? (
        <p role="status">
          Cancelamento aguardando confirmação do Mercado Pago.
        </p>
      ) : null}
      {current?.cancellationState === "review" ? (
        <p role="status">
          Cancelamento em revisão. A renovação ainda pode estar ativa.
        </p>
      ) : null}
      {current?.state === "approved" &&
      (current.cancellationState === "pending" ||
        current.cancellationState === "review") ? (
        <Button variant="secondary" onClick={checkout.reload}>
          Atualizar status
        </Button>
      ) : null}
      {!checkout.pending && current?.canCancel ? (
        confirmCancellation ? (
          <div role="group" aria-label="Confirmar cancelamento da assinatura">
            <p>
              O cancelamento interrompe a renovação após a confirmação do
              Mercado Pago. O período já pago é preservado.
            </p>
            <Button
              variant="danger"
              loading={cancelling}
              onClick={() => void cancelCheckout(current.id)}
            >
              Confirmar cancelamento
            </Button>
            <Button
              variant="secondary"
              disabled={cancelling}
              onClick={() => setConfirmCancellation(false)}
            >
              Voltar
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            onClick={() => setConfirmCancellation(true)}
          >
            {current.cancellationState === "review"
              ? "Solicitar nova verificação"
              : "Cancelar renovação"}
          </Button>
        )
      ) : null}
      {selectedPlan &&
      !checkout.pending &&
      !checkout.error &&
      (!current ||
        current.state === "rejected" ||
        current.state === "cancelled") ? (
        <form aria-label={copy.form} onSubmit={submit}>
          <Field label="Plano" required>
            {(control) => (
              <Select
                {...control}
                name="plan"
                value={planCode}
                onChange={(event) => setPlanCode(event.target.value)}
              >
                {offers.data?.plans?.map((plan) => (
                  <option key={plan.code} value={plan.code}>
                    {plan.name} · {money(plan.monthlyBrl)}/mês
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {cardForm ? null : (
            <Field label={copy.buyerLabel} required>
              {(control) => (
                <Input {...control} name="payerEmail" type="email" />
              )}
            </Field>
          )}
          {siteAddon && siteAddon.monthlyCents !== null ? (
            <Checkbox
              name="addons"
              value={siteAddon.code}
              checked={includeSite}
              onChange={(event) => setIncludeSite(event.target.checked)}
              label={`Incluir Site · ${money(siteMonthly)}/mês`}
            />
          ) : null}
          <output aria-live="polite">
            {copy.totalMonthly}{" "}
            {money(selectedPlan.monthlyBrl + (includeSite ? siteMonthly : 0))}.
          </output>
          {cardForm ? (
            <a
              className="btn btn-primary"
              href={`/acessos/cartao?plano=${encodeURIComponent(planCode)}&site=${includeSite ? "1" : "0"}`}
            >
              Continuar para pagamento com cartão
            </a>
          ) : (
            <Button type="submit" loading={busy}>
              {copy.start}
            </Button>
          )}
        </form>
      ) : null}
    </section>
  );
}

function AddonQuote({ offers }: { offers: ApiSchema<"CheckoutOffers"> }) {
  const [quote, setQuote] = useState<ApiSchema<"CommercialQuoteView">>();
  const [error, setError] = useState<Error>();
  const [pending, setPending] = useState(false);

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(undefined);
    setPending(true);
    try {
      setQuote(
        await api("/clinic/billing/quote", "POST", {
          plan: data.get("quotePlan"),
          offerVersion: offers.version,
          addons: data.getAll("addons"),
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause : new Error("Proposta indisponível."),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form aria-label="Proposta de adicionais" onSubmit={preview}>
      <fieldset disabled={pending} onChange={() => setQuote(undefined)}>
        <legend>Adicionais</legend>
        <Field label="Plano da proposta" required>
          {(control) => (
            <Select {...control} name="quotePlan">
              {offers.plans.map((plan) => (
                <option key={plan.code} value={plan.code}>
                  {plan.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {offers.addons.map((item) => (
          <Checkbox
            key={item.code}
            name="addons"
            value={item.code}
            label={
              item.monthlyCents === null
                ? `${item.name} · sob cotação`
                : `${item.name} · ${money(item.monthlyCents / 100)}/mês`
            }
          />
        ))}
      </fieldset>
      <Button type="submit" variant="secondary" loading={pending}>
        Calcular proposta
      </Button>
      <Fault error={error} />
      {quote ? (
        <output aria-live="polite">
          {money(quote.quotedMonthlyCents / 100)} por mês. Proposta sem
          cobrança.
        </output>
      ) : null}
    </form>
  );
}
