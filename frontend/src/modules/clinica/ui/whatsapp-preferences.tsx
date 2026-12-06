"use client";

import { type FormEvent, useState } from "react";
import { Button, Card, Checkbox, Fault, SkeletonText } from "@/design-system";
import { api, type ApiSchema, useResource } from "@/shared/api";

const path = "/clinic/whatsapp/preferences";
const notices = [
  ["receipt", "Comprovante de agendamento"],
  ["reminder", "Lembrete de agendamento"],
  ["reschedule", "Aviso de reagendamento"],
  ["cancellation", "Aviso de cancelamento"],
];

export function WhatsAppPreferences({ editable }: { editable: boolean }) {
  const settings = useResource<ApiSchema<"WhatsAppPreferences">>(path);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<Error>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const enabled = new FormData(event.currentTarget).getAll("enabled");
    setError(undefined);
    setSaved(false);
    setSaving(true);
    try {
      await api(path, "PUT", {
        disabledKinds: notices
          .map(([kind]) => kind)
          .filter((kind) => !enabled.includes(kind)),
      });
      settings.reload();
      setSaved(true);
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Notificações automáticas por WhatsApp">
      <p>
        Os avisos precisam de um remetente ativo e dos modelos aprovados pela
        Meta.
      </p>
      <Fault error={error ?? settings.error} />
      {settings.pending ? <SkeletonText /> : null}
      {settings.error ? (
        <Button variant="secondary" onClick={settings.reload}>
          Recarregar notificações
        </Button>
      ) : null}
      {settings.data ? (
        <form onSubmit={save} key={settings.data.disabledKinds?.join(",")}>
          <fieldset disabled={!editable || saving}>
            <legend>Tipos de aviso</legend>
            {notices.map(([kind, label]) => (
              <Checkbox
                key={kind}
                name="enabled"
                value={kind}
                label={label}
                defaultChecked={!settings.data?.disabledKinds?.includes(kind)}
              />
            ))}
          </fieldset>
          {editable ? (
            <Button type="submit" loading={saving}>
              Salvar notificações
            </Button>
          ) : null}
        </form>
      ) : null}
      {saved ? <p role="status">Notificações salvas.</p> : null}
    </Card>
  );
}
