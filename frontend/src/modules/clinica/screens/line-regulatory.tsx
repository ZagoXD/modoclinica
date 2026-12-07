"use client";

import { type FormEvent, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  Fault,
  Field,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";

const status: Record<string, string> = {
  awaiting_documents: "Aguardando documentos",
  submitting: "Enviando documentos à Twilio",
  checking: "Em análise pela Twilio",
  review: "Envio em conferência pela operação",
  rejected: "Documentos recusados. Confira os dados e envie novamente.",
  approved: "Documentação aprovada pela Twilio",
};

const fields = [
  ["legalName", "Razão social"],
  ["taxId", "CNPJ"],
  ["email", "E-mail para contato"],
  ["street", "Endereço completo"],
  ["city", "Cidade"],
  ["state", "UF"],
  ["postal", "CEP"],
] as const;

export function LineRegulatory({ orderId }: { orderId: string }) {
  const path = `/clinic/whatsapp/line-orders/${orderId}/regulatory`;
  const current = useResource<ApiSchema<"RegulatoryView">>(path);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const files = useRef<Record<string, File>>({});
  const requirements = useResource<ApiSchema<"DocumentRequirement">[]>(
    editing ? path + "/requirements" : null,
  );
  const state = current.data?.state;
  const canSubmit = state === "awaiting_documents" || state === "rejected";

  async function change(route: string, body?: FormData) {
    setBusy(true);
    setError(undefined);
    try {
      await api(route, "POST", body);
      setEditing(false);
      files.current = {};
      current.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    for (const [name, file] of Object.entries(files.current)) {
      body.set(name, file);
    }
    void change(path, body);
  }

  return (
    <section aria-label="Documentação da linha">
      <h3>Documentação da linha</h3>
      <Fault error={error ?? current.error ?? requirements.error} />
      {error instanceof ApiError &&
      error.details.code === "billing_upgrade_required" ? (
        <a href="/painel#assinatura">Ver planos e assinatura</a>
      ) : null}
      {current.pending || requirements.pending ? <SkeletonText /> : null}
      {current.error ? (
        <Button onClick={current.reload}>Recarregar documentação</Button>
      ) : null}
      {requirements.error ? (
        <Button onClick={requirements.reload}>Recarregar requisitos</Button>
      ) : null}
      {current.data && !current.data.enabled ? (
        <p>
          A operação ainda precisa habilitar o cadastro na Twilio para a
          clínica.
        </p>
      ) : null}
      {state ? <p role="status">{status[state]}</p> : null}
      {current.data?.enabled && canSubmit && !editing ? (
        <Button onClick={() => setEditing(true)}>
          Preparar documentos da clínica
        </Button>
      ) : null}
      {state === "checking" ||
      state === "review" ||
      state === "submitting" ||
      state === "approved" ? (
        <Button loading={busy} onClick={() => void change(path + "/refresh")}>
          Consultar análise da Twilio
        </Button>
      ) : null}
      {canSubmit && editing && requirements.data ? (
        <form aria-label="Enviar documentos do titular" onSubmit={submit}>
          {fields.map(([name, label]) => (
            <Field label={label} key={name} required>
              {(control) => (
                <Input
                  {...control}
                  name={name}
                  type={name === "email" ? "email" : "text"}
                />
              )}
            </Field>
          ))}
          {requirements.data.map((item, index) => (
            <fieldset key={item.key}>
              <legend>{item.label}</legend>
              <Field label={`Tipo de comprovante ${index + 1}`} required>
                {(control) => (
                  <Select {...control} name={`type${index}`} defaultValue="">
                    <option value="">Selecione</option>
                    {item.options.map((option) => (
                      <option key={option.type} value={option.type}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={`Arquivo ${index + 1}`} required>
                {(control) => (
                  <Input
                    {...control}
                    name={`document${index}`}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    onChange={({ currentTarget }) => {
                      const selected = currentTarget.files?.[0];
                      if (selected)
                        files.current[currentTarget.name] = selected;
                      else delete files.current[currentTarget.name];
                    }}
                  />
                )}
              </Field>
            </fieldset>
          ))}
          <p>Use PDF, PNG ou JPEG de até 1 MiB por comprovante.</p>
          <Checkbox
            required
            name="consent"
            value="1"
            label="Autorizo o envio à Twilio dos dados e comprovantes da clínica para validar esta linha."
          />
          <Button type="submit" loading={busy}>
            Enviar para análise
          </Button>
        </form>
      ) : null}
    </section>
  );
}
