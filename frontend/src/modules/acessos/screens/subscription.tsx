"use client";

import { type FormEvent, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Fault,
  Field,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, type ApiSchema, useResource } from "@/shared/api";
import { useSubscription } from "../api/access";
import { dateTime, money, statuses } from "@/shared/lib";

export function Subscription({ allowed }: { allowed: boolean }) {
  const subscription = useSubscription(allowed);
  return (
    <Card
      title={
        subscription.data?.state.code === "demonstration"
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
              {statuses[subscription.data.state.code]}
            </Badge>
          </p>
          {subscription.data.state.demonstrationExpiresAt ? (
            <p>
              Sem cobrança. Acesso até{" "}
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
          {subscription.data.checkoutAvailable ? <TestCheckout /> : null}
        </>
      ) : null}
    </Card>
  );
}

const checkoutRoute = "/clinic/billing/checkout";

function TestCheckout() {
  const offers = useResource<ApiSchema<"CheckoutOffers">>(
    "/clinic/billing/offers",
  );
  const checkout = useResource<ApiSchema<"CheckoutView">>(checkoutRoute);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [attemptId] = useState(() => globalThis.crypto.randomUUID());
  const current = checkout.data;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offers.data) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await api(checkoutRoute, "POST", {
        id: current ? globalThis.crypto.randomUUID() : attemptId,
        plan: data.get("plan"),
        payerEmail: data.get("payerEmail"),
        offerVersion: offers.data.version,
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

  return (
    <section aria-label="Checkout de teste">
      <h3>Checkout de teste</h3>
      <Fault error={error ?? checkout.error ?? offers.error} />
      {offers.data?.addons?.length ? <AddonQuote offers={offers.data} /> : null}
      {checkout.pending || offers.pending ? <SkeletonText /> : null}
      {current?.state === "approved" ? (
        <p>Pagamento de teste aprovado.</p>
      ) : null}
      {current?.state === "rejected" ? (
        <p>Pagamento de teste recusado.</p>
      ) : null}
      {current?.state === "cancelled" ? (
        <p>Assinatura de teste cancelada no Mercado Pago.</p>
      ) : null}
      {current?.state === "pending" ? (
        <>
          <p>Aguardando confirmação de pagamento.</p>
          {current.checkoutUrl ? (
            <a className="btn btn-primary" href={current.checkoutUrl}>
              Abrir Mercado Pago
            </a>
          ) : null}
          <Button variant="secondary" onClick={checkout.reload}>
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
      {offers.data &&
      !checkout.pending &&
      !checkout.error &&
      (!current ||
        current.state === "rejected" ||
        current.state === "cancelled") ? (
        <form aria-label="Iniciar teste de assinatura" onSubmit={submit}>
          <Field label="Plano" required>
            {(control) => (
              <Select {...control} name="plan">
                {offers.data?.plans?.map((plan) => (
                  <option key={plan.code} value={plan.code}>
                    {plan.name} · {money(plan.monthlyBrl)}/mês
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="E-mail do comprador de teste" required>
            {(control) => <Input {...control} name="payerEmail" type="email" />}
          </Field>
          <Button type="submit" loading={busy}>
            Iniciar checkout de teste
          </Button>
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
