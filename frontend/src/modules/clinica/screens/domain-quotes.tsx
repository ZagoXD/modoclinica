"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Card, Fault, SkeletonText } from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";
import { dateTime, money } from "@/shared/lib";

const root = "/clinic/site/quotes";
const states: Record<string, string> = {
  offered: "Aguardando aceite",
  accepted: "Aceite registrado",
  settled: "Valor conciliado",
  expired: "Prazo encerrado",
  superseded: "Substituída",
  withdrawn: "Retirada",
};

export function DomainQuotes({ editable }: { editable: boolean }) {
  const quotes = useResource<ApiSchema<"DomainQuoteView">[]>(root);
  const [accepting, setAccepting] = useState<string>();
  const [error, setError] = useState<Error>();
  const [notice, setNotice] = useState(false);

  async function accept(quote: ApiSchema<"DomainQuoteView">) {
    setAccepting(quote.id);
    setError(undefined);
    setNotice(false);
    try {
      await api(root + "/" + quote.id + "/accept", "POST", {
        version: quote.version,
      });
      setNotice(true);
      quotes.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error("Não foi possível aceitar a cotação."),
      );
    } finally {
      setAccepting(undefined);
    }
  }

  return (
    <Card title="Cotações de domínio">
      {quotes.pending ? <SkeletonText /> : null}
      <Fault error={error ?? quotes.error} />
      {error instanceof ApiError &&
      error.details.code === "billing_upgrade_required" ? (
        <Link href="/painel#assinatura">Ver planos e assinatura</Link>
      ) : null}
      {quotes.error ? (
        <Button variant="secondary" onClick={quotes.reload}>
          Recarregar cotações
        </Button>
      ) : null}
      {notice ? <Alert tone="success">Aceite enviado à operação.</Alert> : null}
      {quotes.data?.length === 0 ? <p>Nenhuma cotação disponível.</p> : null}
      {quotes.data ? (
        <ul aria-label="Histórico de cotações">
          {quotes.data.map((quote) => (
            <li key={quote.id}>
              <h3>{quote.hostname}</h3>
              <p>
                {quote.operation === "renewal" ? "Renovação" : "Registro"} ·{" "}
                {quote.registrar} · {quote.periodMonths} meses ·{" "}
                {money(quote.amountCents / 100)} avulso
              </p>
              <p>
                Versão {quote.version} · {states[quote.state]} ·{" "}
                <time dateTime={quote.expiresAt}>
                  Validade {dateTime(quote.expiresAt, "America/Sao_Paulo")}
                </time>
              </p>
              {editable && quote.state === "offered" ? (
                <Button
                  variant="secondary"
                  loading={accepting === quote.id}
                  disabled={accepting !== undefined}
                  onClick={() => void accept(quote)}
                >
                  Aceitar versão {quote.version}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
