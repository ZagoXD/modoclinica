"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { Button, Card, Fault, Field, Input, Wait } from "@/design-system";
import { ApiError, api, type ApiSchema, useResource } from "@/shared/api";

const endpoint = "/clinic/whatsapp/demo-channel";

export function DemoWhatsApp({
  editable,
  complimentary = false,
}: {
  editable: boolean;
  complimentary?: boolean;
}) {
  const channel = useResource<ApiSchema<"DemoWhatsAppChannel">>(endpoint);
  const current = channel.data;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error>();

  async function change(enabled: boolean | null, sender?: string) {
    setSaving(true);
    setError(undefined);
    try {
      if (enabled === null) await api(endpoint, "DELETE");
      else await api(endpoint, "PUT", { enabled, sender });
      channel.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setSaving(false);
    }
  }

  function bind(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(true, String(new FormData(event.currentTarget).get("sender")));
  }

  if (channel.error instanceof ApiError && channel.error.status === 404)
    return null;

  return (
    <Card title={complimentary ? "WhatsApp" : "WhatsApp da demonstração"}>
      {channel.pending ? <Wait>Carregando remetente…</Wait> : null}
      <Fault error={channel.error ?? error} />
      {error instanceof ApiError &&
      error.details.code === "billing_upgrade_required" ? (
        <Link href="/painel#assinatura">Ver planos e assinatura</Link>
      ) : null}
      {channel.error ? (
        <Button variant="secondary" onClick={channel.reload}>
          Recarregar remetente
        </Button>
      ) : null}
      {current ? (
        <>
          {current.linked ? <p>Número Twilio {current.sender}</p> : null}
          <p role="status">
            {current.linked
              ? current.enabled
                ? "Remetente vinculado"
                : "Canal pausado"
              : "Nenhum remetente vinculado"}
          </p>
          <p>
            {complimentary
              ? "Envios disponíveis para o destinatário autorizado da clínica."
              : "O teste usa apenas o destinatário autorizado para esta demonstração."}
          </p>
          {editable && current.linked ? (
            <Button
              variant="secondary"
              loading={saving}
              onClick={() => void change(!current.enabled)}
            >
              {current.enabled ? "Pausar WhatsApp" : "Reativar WhatsApp"}
            </Button>
          ) : null}
          {editable && !current.linked ? (
            <form
              aria-label={
                complimentary
                  ? "Vincular remetente"
                  : "Vincular remetente da demonstração"
              }
              onSubmit={bind}
            >
              <Field label="Número Twilio com código do país" required>
                {(control) => (
                  <Input
                    {...control}
                    type="tel"
                    name="sender"
                    maxLength={16}
                    required
                  />
                )}
              </Field>
              <Button type="submit" loading={saving} disabled={saving}>
                Vincular remetente
              </Button>
            </form>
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
