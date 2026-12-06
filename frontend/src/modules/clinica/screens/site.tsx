"use client";

import { type FormEvent, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Fault,
  Field,
  Input,
  Select,
  SkeletonText,
  Textarea,
} from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";
import { SitePresentation } from "../ui/site-presentation";
import { DomainExits } from "./domain-exits";

const root = "/clinic/site";
const sections = [
  ["intro", "Apresentação"],
  ["services", "Serviços"],
  ["address", "Endereço"],
  ["phone", "Telefone"],
];

export function ClinicSiteEditor({
  editable,
  includeDomainExits = false,
  demoDomain = false,
  complimentary = false,
}: {
  editable: boolean;
  includeDomainExits?: boolean;
  demoDomain?: boolean;
  complimentary?: boolean;
}) {
  const site = useResource<ApiSchema<"ClinicSiteView">>(root);
  const [error, setError] = useState<Error>();
  const [action, setAction] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function change(name: string, operation: () => Promise<unknown>) {
    setAction(name);
    setError(undefined);
    setNotice(undefined);
    try {
      await operation();
      setNotice(name);
      site.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error("Não foi possível atualizar o site."),
      );
    } finally {
      setAction(undefined);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const visible = data.getAll("visibleSection");
    data.delete("visibleSection");
    const hiddenSections = sections
      .map(([id]) => id)
      .filter((id) => !visible.includes(id));
    void change("Rascunho salvo", () =>
      api(root + "/draft", "PUT", {
        ...Object.fromEntries(data),
        hiddenSections: hiddenSections.length ? hiddenSections : undefined,
      }),
    );
  }

  function bindDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const hostname = new FormData(event.currentTarget).get("hostname");
    void change("Domínio vinculado", () =>
      api(root + "/demo-domain", "PUT", { hostname }),
    );
  }

  const unavailable =
    site.error instanceof ApiError && site.error.status === 404;
  const draft = site.data?.draft;
  return (
    <>
      <Card title="Site da clínica">
        {site.pending ? <SkeletonText /> : null}
        {unavailable && !demoDomain ? (
          <p>A operação ainda precisa vincular um domínio à clínica.</p>
        ) : null}
        <Fault error={error ?? (unavailable ? undefined : site.error)} />
        {notice ? <Alert tone="success">{notice}</Alert> : null}
        {demoDomain && !site.pending && (!site.error || unavailable) ? (
          site.data?.hostname ? (
            editable ? (
              <>
                <p>Desvincular tira o site do ar e preserva o rascunho.</p>
                <Button
                  variant="secondary"
                  disabled={Boolean(action)}
                  onClick={() =>
                    void change("Domínio desvinculado", () =>
                      api(root + "/demo-domain", "DELETE"),
                    )
                  }
                >
                  Desvincular domínio
                </Button>
              </>
            ) : null
          ) : (
            <>
              <p>Nenhum domínio vinculado.</p>
              {editable ? (
                <form
                  aria-label={
                    complimentary
                      ? "Vincular domínio"
                      : "Vincular domínio da demonstração"
                  }
                  onSubmit={bindDomain}
                >
                  <Field
                    label={
                      complimentary
                        ? "Domínio da clínica"
                        : "Domínio reservado para a demonstração"
                    }
                    required
                  >
                    {(control) => (
                      <Input
                        {...control}
                        name="hostname"
                        maxLength={253}
                        required
                      />
                    )}
                  </Field>
                  <Button type="submit" disabled={Boolean(action)}>
                    Vincular domínio
                  </Button>
                </form>
              ) : null}
            </>
          )
        ) : null}
        {site.data ? (
          <>
            {site.data.hostname ? (
              <p>
                {site.data.hostname} ·{" "}
                {site.data.verified
                  ? "Domínio verificado"
                  : "Aguardando verificação"}
              </p>
            ) : !demoDomain ? (
              <p>A operação ainda precisa vincular um domínio à clínica.</p>
            ) : null}
            {site.data.verified && !site.data.publicationAllowed ? (
              <p>Ative o adicional Site antes de publicar.</p>
            ) : null}
            <form aria-label="Rascunho do site" onSubmit={submit}>
              <Field label="Nome público" required>
                {(control) => (
                  <Input
                    {...control}
                    name="name"
                    defaultValue={draft?.name ?? ""}
                    maxLength={120}
                    disabled={!editable}
                  />
                )}
              </Field>
              <Field label="Apresentação" required>
                {(control) => (
                  <Textarea
                    {...control}
                    name="intro"
                    defaultValue={draft?.intro ?? ""}
                    maxLength={600}
                    disabled={!editable}
                  />
                )}
              </Field>
              <Field label="Layout" required>
                {(control) => (
                  <Select
                    {...control}
                    name="layout"
                    defaultValue={draft?.layout ?? "essencial"}
                    disabled={!editable}
                  >
                    <option value="essencial">Essencial</option>
                    <option value="clareza">Clareza</option>
                  </Select>
                )}
              </Field>
              <Field
                label="Telefone público"
                hint="Use o formato internacional com + e DDD."
              >
                {(control) => (
                  <Input
                    {...control}
                    name="phone"
                    type="tel"
                    defaultValue={draft?.phone ?? ""}
                    maxLength={16}
                    disabled={!editable}
                  />
                )}
              </Field>
              <Field label="Endereço público">
                {(control) => (
                  <Input
                    {...control}
                    name="address"
                    defaultValue={draft?.address ?? ""}
                    maxLength={220}
                    disabled={!editable}
                  />
                )}
              </Field>
              <Field label="Serviços exibidos">
                {(control) => (
                  <Textarea
                    {...control}
                    name="services"
                    defaultValue={draft?.services ?? ""}
                    maxLength={850}
                    disabled={!editable}
                  />
                )}
              </Field>
              <fieldset
                disabled={!editable}
                key={draft?.hiddenSections?.join(",") ?? ""}
              >
                <legend>Seções publicadas</legend>
                {sections.map(([id, label]) => (
                  <Checkbox
                    key={id}
                    name="visibleSection"
                    value={id}
                    label={`Exibir ${label.toLowerCase()}`}
                    defaultChecked={!draft?.hiddenSections?.includes(id)}
                  />
                ))}
              </fieldset>
              {editable ? (
                <Button
                  type="submit"
                  loading={action === "Rascunho salvo"}
                  disabled={Boolean(action)}
                >
                  Salvar rascunho
                </Button>
              ) : null}
            </form>
            {draft ? (
              <details>
                <summary>Prévia do rascunho salvo</summary>
                <SitePresentation content={draft} preview />
              </details>
            ) : null}
            {editable &&
            site.data.verified &&
            site.data.publicationAllowed &&
            draft ? (
              <Button
                variant="secondary"
                disabled={Boolean(action)}
                onClick={() =>
                  change("Site publicado", () =>
                    api(root + "/publication", "POST"),
                  )
                }
              >
                Publicar site
              </Button>
            ) : null}
            {editable && site.data.publishedAt ? (
              <Button
                variant="ghost"
                disabled={Boolean(action)}
                onClick={() =>
                  change("Publicação anterior restaurada", () =>
                    api(root + "/rollback", "POST"),
                  )
                }
              >
                Restaurar publicação anterior
              </Button>
            ) : null}
          </>
        ) : null}
      </Card>
      {includeDomainExits && !unavailable ? (
        <DomainExits
          hostname={site.data?.hostname ?? null}
          onRequested={site.reload}
        />
      ) : null}
    </>
  );
}
