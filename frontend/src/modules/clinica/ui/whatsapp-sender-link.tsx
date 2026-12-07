"use client";

import { useState } from "react";
import { Button, Card, Fault, Wait } from "@/design-system";
import { ApiError, api, type ApiSchema, useResource } from "@/shared/api";
import { ActionForm, choices, field, text } from "@/shared/forms";

const endpoint = "/clinic/whatsapp/sender-link";
const sources = {
  clinic_number: "Número da clínica",
  existing_twilio: "Remetente já cadastrado na Twilio",
};
const states: Record<string, string> = {
  pending: "Aguardando verificação",
  verified: "Titularidade verificada",
  approved: "Vínculo simulado aprovado",
  rejected: "Solicitação recusada",
  detached: "Remetente desvinculado",
};

export function WhatsAppSenderLink({
  editable,
  requiresUpgrade = false,
}: {
  editable: boolean;
  requiresUpgrade?: boolean;
}) {
  const links = useResource<ApiSchema<"SenderLink">[]>(endpoint);
  const current = links.data?.[0];
  const canRequest =
    editable &&
    links.data &&
    (!current || current.state === "rejected" || current.state === "detached");
  const [detaching, setDetaching] = useState(false);
  const [detachError, setDetachError] = useState<Error>();

  async function detach(id: string) {
    setDetaching(true);
    setDetachError(undefined);
    try {
      await api(endpoint + "/" + id, "DELETE");
      links.reload();
    } catch (cause) {
      setDetachError(cause as Error);
    } finally {
      setDetaching(false);
    }
  }

  if (links.error instanceof ApiError && links.error.status === 404)
    return null;

  return (
    <Card title="Vincular número existente ao WhatsApp">
      <p>A operação verifica a titularidade antes de concluir o vínculo.</p>
      {links.pending ? <Wait>Carregando vínculo do WhatsApp…</Wait> : null}
      <Fault error={links.error ?? detachError} />
      {links.error ? (
        <Button variant="secondary" onClick={links.reload}>
          Recarregar vínculo
        </Button>
      ) : null}
      {current ? (
        <>
          <p>{current.sender}</p>
          <p role="status">{states[current.state]}</p>
          {requiresUpgrade && !canRequest ? (
            <p>
              Para concluir o vínculo,{" "}
              <a href="/painel#assinatura">assine um plano</a>.
            </p>
          ) : null}
          {editable && !canRequest ? (
            <Button
              variant="secondary"
              loading={detaching}
              onClick={() => void detach(current.id)}
            >
              Desvincular remetente
            </Button>
          ) : null}
        </>
      ) : null}
      {canRequest ? (
        <ActionForm
          label="Solicitar vínculo"
          fields={[
            field("sender", "Número com código do país", {
              type: "tel",
              required: true,
            }),
            field("source", "Origem do remetente", {
              options: choices(sources),
              required: true,
            }),
          ]}
          onSubmit={async (data) => {
            await api(endpoint, "POST", {
              sender: text(data, "sender"),
              source: text(data, "source"),
            });
            links.reload();
          }}
        />
      ) : null}
    </Card>
  );
}
