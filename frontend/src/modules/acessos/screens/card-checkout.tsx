"use client";

import { useEffect, useId, useState } from "react";
import {
  Button,
  Card,
  Fault,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, type ApiSchema } from "@/shared/api";
import { money } from "@/shared/lib";
import styles from "./card-checkout.module.css";

type CardField = { id: string; placeholder?: string };
type CardFieldName =
  | "cardNumber"
  | "expirationDate"
  | "securityCode"
  | "cardholderName"
  | "issuer"
  | "installments"
  | "identificationType"
  | "identificationNumber"
  | "cardholderEmail";
export type CardFormFactory = (options: {
  amount: string;
  iframe: true;
  form: Record<CardFieldName, CardField> & { id: string };
  callbacks: {
    onFormMounted(error?: unknown): void;
    onSubmit(event: Event): void;
    onError(error: unknown): void;
  };
}) => {
  getCardFormData(): { token?: string; cardholderEmail?: string };
  unmount(): void;
};

type Order = {
  plan: string;
  name: string;
  addons: string[];
  version: number;
  amountCents: number;
  convertCoupon?: boolean;
  live?: boolean;
};

const paymentCopy = {
  live: {
    rejected: "Pagamento recusado.",
    form: "Cartão da assinatura",
    legend: "Dados do cartão",
    email: "E-mail do comprador",
    confirm: "Confirmar assinatura",
  },
  test: {
    rejected: "Pagamento de teste recusado.",
    form: "Cartão da assinatura de teste",
    legend: "Dados do cartão de teste",
    email: "E-mail do comprador de teste",
    confirm: "Confirmar assinatura de teste",
  },
};

export function CardCheckout({
  order,
  createCardForm,
}: {
  order: Order;
  createCardForm: CardFormFactory;
}) {
  const [round, setRound] = useState(0);
  return (
    <Card
      title={
        order.live ? "Pagamento com cartão" : "Pagamento de teste com cartão"
      }
    >
      <p>
        {order.name} · {money(order.amountCents / 100)} por mês.
      </p>
      <CardFields
        key={round}
        order={order}
        createCardForm={createCardForm}
        retry={() => setRound((value) => value + 1)}
      />
      <a href="/painel">Voltar para assinatura</a>
    </Card>
  );
}

function CardFields({
  order,
  createCardForm,
  retry,
}: {
  order: Order;
  createCardForm: CardFormFactory;
  retry(): void;
}) {
  const id = useId();
  const copy = order.live ? paymentCopy.live : paymentCopy.test;
  const [attempt] = useState(() => globalThis.crypto.randomUUID());
  const [state, setState] = useState<
    "loading" | "ready" | "submitting" | "result" | "error" | "unavailable"
  >("loading");
  const [fault, setFault] = useState<string>();
  const [result, setResult] =
    useState<Pick<ApiSchema<"CheckoutView">, "state">>();

  useEffect(() => {
    let sending = false;
    let active = true;

    function fail(message: string, next: "ready" | "error" | "unavailable") {
      if (!active) return;
      setFault(message);
      setState(next);
    }

    const handle = createCardForm({
      amount: (order.amountCents / 100).toFixed(2),
      iframe: true,
      form: {
        id,
        cardNumber: { id: id + "-number", placeholder: "Número do cartão" },
        expirationDate: { id: id + "-expiry", placeholder: "MM/AA" },
        securityCode: { id: id + "-cvv", placeholder: "Código de segurança" },
        cardholderName: { id: id + "-name" },
        issuer: { id: id + "-issuer" },
        installments: { id: id + "-installments" },
        identificationType: { id: id + "-document-type" },
        identificationNumber: { id: id + "-document-number" },
        cardholderEmail: { id: id + "-email" },
      },
      callbacks: {
        onFormMounted(error) {
          if (error)
            fail(
              "Não foi possível carregar os campos de cartão.",
              "unavailable",
            );
          else if (active) setState("ready");
        },
        onError() {
          if (!sending)
            fail("Verifique os dados do cartão e tente novamente.", "ready");
        },
        onSubmit(event) {
          event.preventDefault();
          if (sending || !active) return;
          const { token, cardholderEmail } = handle.getCardFormData();
          if (!token || !cardholderEmail) {
            fail(
              "O Mercado Pago não conseguiu validar os dados do cartão.",
              "ready",
            );
            return;
          }
          sending = true;
          setFault(undefined);
          setState("submitting");
          void api<ApiSchema<"CheckoutView">>(
            "/clinic/billing/checkout",
            "POST",
            {
              id: attempt,
              plan: order.plan,
              addons: order.addons,
              offerVersion: order.version,
              payerEmail: cardholderEmail,
              cardToken: token,
              ...(order.convertCoupon ? { convertCoupon: true } : {}),
            },
          )
            .then((checkout) => {
              if (!active) return;
              setResult(checkout);
              setState("result");
            })
            .catch(() => {
              fail(
                "Não foi possível confirmar o envio. Confira o status da assinatura antes de tentar novamente.",
                "error",
              );
            });
        },
      },
    });
    return () => {
      active = false;
      handle.unmount();
    };
  }, [attempt, createCardForm, id, order]);

  return (
    <>
      {state === "loading" ? <SkeletonText /> : null}
      <Fault error={fault ? new Error(fault) : undefined} />
      {result?.state === "rejected" ? (
        <p role="alert">{copy.rejected}</p>
      ) : null}
      {result && result.state !== "rejected" ? (
        <p role="status">
          Solicitação enviada. Acompanhe a confirmação na página de assinatura.
        </p>
      ) : null}
      <form
        id={id}
        aria-label={copy.form}
        onSubmit={(event) => event.preventDefault()}
        hidden={
          state === "result" || state === "error" || state === "unavailable"
        }
      >
        <fieldset disabled={state === "submitting"}>
          <legend>{copy.legend}</legend>
          <div className={styles.fields}>
            <div>
              <span>Número do cartão</span>
              <div id={id + "-number"} className={styles.secureField} />
            </div>
            <div>
              <span>Vencimento</span>
              <div id={id + "-expiry"} className={styles.secureField} />
            </div>
            <div>
              <span>Código de segurança</span>
              <div id={id + "-cvv"} className={styles.secureField} />
            </div>
            <label className="field">
              <span className="lbl">Titular do cartão</span>
              <Input id={id + "-name"} required autoComplete="off" />
            </label>
            <label className="field">
              <span className="lbl">Banco emissor</span>
              <Select id={id + "-issuer"} />
            </label>
            <label className="field">
              <span className="lbl">Tipo de documento</span>
              <Select id={id + "-document-type"} />
            </label>
            <label className="field">
              <span className="lbl">Número do documento</span>
              <Input id={id + "-document-number"} required autoComplete="off" />
            </label>
            <label className="field">
              <span className="lbl">{copy.email}</span>
              <Input
                id={id + "-email"}
                type="email"
                required
                autoComplete="off"
              />
            </label>
            <select
              id={id + "-installments"}
              aria-label="Parcelas do cartão"
              hidden
            />
          </div>
        </fieldset>
        <Button
          type="submit"
          loading={state === "submitting"}
          disabled={state !== "ready"}
        >
          {copy.confirm}
        </Button>
      </form>
      {result?.state === "rejected" ? (
        <Button variant="secondary" onClick={retry}>
          Usar outro cartão
        </Button>
      ) : null}
      {state === "unavailable" ? (
        <Button variant="secondary" onClick={retry}>
          Tentar carregar novamente
        </Button>
      ) : null}
    </>
  );
}
