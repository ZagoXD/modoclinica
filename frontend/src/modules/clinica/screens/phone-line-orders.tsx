"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import {
  Button,
  Card,
  Fault,
  Field,
  Input,
  SkeletonText,
} from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";
import { dateTime, money } from "@/shared/lib";
import { LineRegulatory } from "./line-regulatory";

const route = "/clinic/whatsapp/line-orders";
type LineOrder = ApiSchema<"LineOrder">;

const states: Record<string, string> = {
  requested: "Aguardando cotação",
  offered: "Cotação disponível",
  accepted: "Aguardando operação",
  stock_unavailable: "DDD indisponível no estoque",
  purchase_declined: "Compra simulada recusada",
  purchase_review: "Resultado da compra em análise",
  simulated: "Provisionamento simulado",
  registration_denied: "Registro do WhatsApp recusado",
  provisioned: "Linha contratada. Conclua o vínculo ao WhatsApp.",
  release_pending: "Aguardando confirmação da liberação",
  released: "Encerrado",
};

export function PhoneLineOrders({
  editable,
  regulatory = false,
}: {
  editable: boolean;
  regulatory?: boolean;
}) {
  const list = useResource<LineOrder[]>(route);
  const [error, setError] = useState<Error>();
  const [pending, setPending] = useState(false);
  const current = list.data?.find((order) => order.state !== "released");

  if (list.error instanceof ApiError && list.error.status === 404) return null;

  async function send(path: string, body: object) {
    setError(undefined);
    setPending(true);
    try {
      await api(path, "POST", body);
      list.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error("Não foi possível atualizar a solicitação."),
      );
    } finally {
      setPending(false);
    }
  }

  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const areaCode = new FormData(event.currentTarget).get("areaCode");
    void send(regulatory ? route + "/quote" : route, { areaCode });
  }

  return (
    <Card title={regulatory ? "Linha dedicada" : "Linha dedicada (simulação)"}>
      <Fault error={error ?? list.error} />
      {error instanceof ApiError &&
      error.details.code === "billing_upgrade_required" ? (
        <Link href="/painel#assinatura">Ver planos e assinatura</Link>
      ) : null}
      {list.pending ? <SkeletonText /> : null}
      {error || list.error ? (
        <Button
          variant="secondary"
          onClick={() => {
            setError(undefined);
            list.reload();
          }}
        >
          Atualizar solicitações
        </Button>
      ) : null}
      {list.data && current ? (
        <>
          <p>
            DDD {current.areaCode} ·{" "}
            {regulatory && current.state === "requested"
              ? "Consulte a disponibilidade na Twilio"
              : (states[current.state] ?? current.state)}
          </p>
          {current.quotedNumber ? (
            <p>Número cotado {current.quotedNumber}</p>
          ) : null}
          {current.providerMonthlyUsd ? (
            <p>
              {new Intl.NumberFormat("pt-BR", {
                style: "currency",
                currency: "USD",
              }).format(Number(current.providerMonthlyUsd))}{" "}
              por mês na Twilio
            </p>
          ) : current.monthlyCents !== null ? (
            <p>
              {money(current.monthlyCents / 100)} por mês
              {current.setupCents !== null && current.setupCents > 0
                ? ` · ${money(current.setupCents / 100)} de adesão`
                : null}
            </p>
          ) : null}
          {current.expiresAt && current.state === "offered" ? (
            <p>
              Cotação versão {current.offerVersion}. Válida até{" "}
              {dateTime(current.expiresAt, "America/Sao_Paulo")}.
            </p>
          ) : null}
          {editable &&
          regulatory &&
          current.providerMonthlyUsd &&
          current.state === "offered" ? (
            <LineRegulatory
              orderId={current.id}
              purchase={
                <Button
                  loading={pending}
                  onClick={() =>
                    void send(`${route}/${current.id}/purchase`, {
                      offerVersion: current.offerVersion,
                    })
                  }
                >
                  Comprar linha
                </Button>
              }
            />
          ) : null}
          {editable &&
          regulatory &&
          current.providerMonthlyUsd &&
          current.state === "purchase_review" ? (
            <Button
              loading={pending}
              onClick={() =>
                void send(`${route}/${current.id}/purchase`, {
                  offerVersion: current.offerVersion,
                })
              }
            >
              Consultar resultado da compra
            </Button>
          ) : null}
          {editable &&
          current.state === "offered" &&
          !current.providerMonthlyUsd ? (
            <Button
              loading={pending}
              onClick={() =>
                void send(`${route}/${current.id}/accept`, {
                  offerVersion: current.offerVersion,
                })
              }
            >
              Aceitar cotação da linha
            </Button>
          ) : null}
        </>
      ) : null}
      {list.data &&
      editable &&
      (!current ||
        (regulatory &&
          ["requested", "offered", "stock_unavailable"].includes(
            current.state,
          ))) ? (
        <form aria-label="Solicitar linha" onSubmit={request}>
          <Field label="DDD da linha" required>
            {(control) => (
              <Input
                {...control}
                name="areaCode"
                defaultValue={current?.areaCode}
                inputMode="numeric"
                maxLength={2}
              />
            )}
          </Field>
          <Button type="submit" loading={pending}>
            {regulatory
              ? "Consultar cotação na Twilio"
              : "Solicitar cotação da linha"}
          </Button>
        </form>
      ) : null}
    </Card>
  );
}
