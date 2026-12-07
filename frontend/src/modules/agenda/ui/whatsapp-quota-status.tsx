"use client";

import { Alert, Button, Card, Fault, Wait } from "@/design-system";
import { ApiError, type ApiSchema, useResource } from "@/shared/api";

export function WhatsAppQuotaStatus() {
  const usage = useResource<ApiSchema<"QuotaSnapshot">[]>(
    "/clinic/whatsapp/quota",
  );
  const cycle = usage.data?.[0];
  if (usage.error instanceof ApiError && usage.error.status === 404)
    return null;
  if (usage.data && !cycle) return null;

  return (
    <Card title="Franquia de WhatsApp">
      {usage.pending ? <Wait>Carregando franquia do WhatsApp…</Wait> : null}
      <Fault error={usage.error} />
      {usage.error ? (
        <Button variant="secondary" onClick={usage.reload}>
          Recarregar franquia
        </Button>
      ) : null}
      {cycle ? (
        <>
          <p>
            {cycle.available} de {cycle.capacity} envios disponíveis
          </p>
          {cycle.paused ? (
            <Alert tone="warning">
              Automações pausadas. Use o canal de atendimento da clínica.
            </Alert>
          ) : cycle.alert === "limit" ? (
            <Alert tone="warning">
              Franquia esgotada. Use o canal de atendimento da clínica.
            </Alert>
          ) : cycle.alert === "near_limit" ? (
            <Alert tone="warning">
              A franquia atingiu 80% do limite do ciclo.
            </Alert>
          ) : null}
          {cycle.pendingReview > 0 ? (
            <p>Envios em revisão: {cycle.pendingReview}</p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
