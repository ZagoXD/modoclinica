"use client";

import { type ComponentType, useCallback, useMemo, useState } from "react";
import { Alert, Fault, SkeletonText } from "@/design-system";
import { type ApiSchema, useResource } from "@/shared/api";
import { useSubscription } from "../api/access";
import { CardCheckout, type CardFormFactory } from "./card-checkout";

declare global {
  interface Window {
    MercadoPago?: new (
      publicKey: string,
      options: { locale: "pt-BR" },
    ) => {
      cardForm: CardFormFactory;
    };
  }
}

type PaymentScriptProps = { src: string; onReady(): void; onError(): void };

export function CardPayment({
  plan,
  site,
  PaymentScript,
}: {
  plan: string;
  site: boolean;
  PaymentScript: ComponentType<PaymentScriptProps>;
}) {
  const subscription = useSubscription(true);
  const offers = useResource<ApiSchema<"CheckoutOffers">>(
    "/clinic/billing/offers",
  );
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkFailed, setSdkFailed] = useState(false);
  const markReady = useCallback(() => setSdkReady(true), []);
  const key = subscription.data?.cardPublicKey;
  const selectedPlan = offers.data?.plans.find((item) => item.code === plan);
  const addon = site
    ? offers.data?.addons.find(
        (item) => item.code === "site" && item.canCheckout,
      )
    : undefined;
  const amountCents = selectedPlan
    ? Math.round(selectedPlan.monthlyBrl * 100) + (addon?.monthlyCents ?? 0)
    : 0;
  const order = useMemo(
    () => ({
      plan,
      name: selectedPlan ? selectedPlan.name + (addon ? " + Site" : "") : "",
      addons: addon ? ["site"] : [],
      version: offers.data?.version ?? 0,
      amountCents,
      convertCoupon: Boolean(subscription.data?.state?.accessCoupon),
      live: Boolean(subscription.data?.liveCheckout),
    }),
    [
      addon,
      amountCents,
      offers.data?.version,
      plan,
      selectedPlan,
      subscription.data?.state?.accessCoupon,
      subscription.data?.liveCheckout,
    ],
  );
  const createCardForm = useMemo(() => {
    if (!sdkReady || !key || !window.MercadoPago) return undefined;
    const provider = new window.MercadoPago(key, { locale: "pt-BR" });
    return provider.cardForm.bind(provider);
  }, [key, sdkReady]);

  const unavailable = !key || !selectedPlan || (site && !addon);
  if (subscription.pending || offers.pending) return <SkeletonText />;
  if (subscription.error || offers.error)
    return <Fault error={subscription.error ?? offers.error} />;
  if (unavailable || sdkFailed || (sdkReady && !createCardForm)) {
    return (
      <Alert tone="warning">
        Formulário de cartão indisponível.{" "}
        <a href="/painel">Voltar para assinatura</a>
      </Alert>
    );
  }
  return (
    <>
      <PaymentScript
        src="https://sdk.mercadopago.com/js/v2"
        onReady={markReady}
        onError={() => setSdkFailed(true)}
      />
      {createCardForm ? (
        <CardCheckout order={order} createCardForm={createCardForm} />
      ) : (
        <SkeletonText />
      )}
    </>
  );
}
