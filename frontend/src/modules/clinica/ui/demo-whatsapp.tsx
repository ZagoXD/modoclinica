"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Card, Fault, Wait } from "@/design-system";
import { ApiError, api, type ApiSchema, useResource } from "@/shared/api";

const endpoint = "/clinic/whatsapp/demo-channel";

export function DemoWhatsApp({ editable }: { editable: boolean }) {
  const channel = useResource<ApiSchema<"DemoWhatsAppChannel">>(endpoint);
  const current = channel.data;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error>();

  async function change(enabled: boolean | null) {
    setSaving(true);
    setError(undefined);
    try {
      if (enabled === null) await api(endpoint, "DELETE");
      else await api(endpoint, "PUT", { enabled });
      channel.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setSaving(false);
    }
  }

  if (channel.error instanceof ApiError && channel.error.status === 404)
    return null;

  return (
    <Card title="WhatsApp da demonstração">
      {channel.pending ? <Wait>Carregando remetente…</Wait> : null}
      <Fault error={channel.error ?? error} />
      {channel.error ? (
        <Button variant="secondary" onClick={channel.reload}>
          Recarregar remetente
        </Button>
      ) : null}
      {current ? (
        <>
          <p>Número Twilio autorizado {current.sender}</p>
          <p role="status">
            {current.linked
              ? current.enabled
                ? "Remetente vinculado"
                : "Canal pausado"
              : "Nenhum remetente vinculado"}
          </p>
          <p>
            O teste usa apenas o destinatário autorizado para esta demonstração.
          </p>
          {editable ? (
            <Button
              variant="secondary"
              loading={saving}
              onClick={() => void change(!current.enabled)}
            >
              {current.linked
                ? current.enabled
                  ? "Pausar WhatsApp"
                  : "Reativar WhatsApp"
                : "Vincular remetente"}
            </Button>
          ) : null}
          {editable && current.linked ? (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => void change(null)}
            >
              Desvincular remetente
            </Button>
          ) : null}
          <Link className="btn btn-secondary" href="/agenda">
            Abrir caixa de WhatsApp
          </Link>
        </>
      ) : null}
    </Card>
  );
}
