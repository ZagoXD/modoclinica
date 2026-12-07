"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Button,
  Card,
  Fault,
  Field,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, type ApiSchema, useResource } from "@/shared/api";
import { DomainRegistrar } from "./domain-registrar";

const path = "/clinic/site/domain-request";
const descriptions: Record<string, string> = {
  awaiting_txt: "Aguardando a confirmação de posse pelo registro TXT.",
  awaiting_zone:
    "Posse confirmada. Aguardando a operação preparar a zona na Cloudflare.",
  awaiting_nameservers: "Aguardando a troca dos nameservers no registrador.",
  awaiting_tls:
    "Aguardando o apontamento DNS e o certificado HTTPS da Cloudflare.",
  awaiting_edge:
    "Posse confirmada. Aguardando a validação do endereço e do HTTPS pela operação.",
  upgrade_required:
    "A preparação do domínio foi concluída. Assine um plano para vincular.",
  awaiting_quote: "Consulte a disponibilidade e o preço do registro.",
  linked:
    "Domínio verificado e vinculado. Publique a revisão no editor do site.",
  expired: "A solicitação expirou. Inicie outra para gerar uma nova prova.",
};

export function DomainOnboarding({
  editable,
  onLinked,
}: {
  editable: boolean;
  onLinked: () => void;
}) {
  const current = useResource<ApiSchema<"DomainOnboardingView">>(path);
  const [mode, setMode] = useState("connect");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const { data: request, reload } = current;
  const linked = useCallback(() => {
    reload();
    onLinked();
  }, [onLinked, reload]);
  const needsSetup =
    request?.state !== "expired" && request?.state !== "linked";

  useEffect(() => {
    if (
      !editable ||
      !request?.automatic ||
      (request.state !== "awaiting_nameservers" &&
        request.state !== "awaiting_tls")
    )
      return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api(path + "/verify", "POST", undefined, controller.signal)
        .then(() => {
          setError(undefined);
          reload();
        })
        .catch((cause: Error) => {
          if (!controller.signal.aborted) setError(cause);
        });
    }, 8000);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [editable, request, reload]);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      current.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void change(async () => {
      const saved = await api<ApiSchema<"DomainOnboardingView">>(path, "PUT", {
        mode,
        hostname: data.get("hostname"),
        zone: data.get("zone"),
      });
      if (saved.automatic && mode !== "register")
        await api(path + "/verify", "POST");
    });
  }

  return (
    <Card title="Configurar domínio">
      <Fault error={error ?? current.error} />
      {current.pending ? <SkeletonText /> : null}
      {current.error ? (
        <Button variant="secondary" onClick={current.reload}>
          Recarregar solicitação
        </Button>
      ) : null}
      {request ? (
        <section aria-label="Solicitação de domínio">
          <h3>{request.hostname}</h3>
          <p role="status">{descriptions[request.state]}</p>
          {request.state === "upgrade_required" ? (
            <Link href="/painel#assinatura">Ver planos e assinatura</Link>
          ) : null}
          {request.mode === "register" && request.state !== "linked" ? (
            <>
              <DomainRegistrar
                hostname={request.hostname}
                editable={editable}
                onLinked={linked}
              />
              <p>
                Se preferir registrar no seu próprio nome e gerenciar a
                renovação, confira a disponibilidade no registrador e depois
                inicie uma solicitação de domínio existente.{" "}
                {request.hostname.endsWith(".br") ? (
                  <a
                    href="https://registro.br/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Consultar no Registro.br
                  </a>
                ) : (
                  <a
                    href="https://dash.cloudflare.com/?to=/:account/domains/register"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Consultar e registrar na Cloudflare
                  </a>
                )}
              </p>
            </>
          ) : null}
          {needsSetup && request.txtName && request.txtValue ? (
            <>
              <p>
                Adicione este registro no serviço que hospeda o DNS do domínio,
                como a Hostinger.
              </p>
              <dl>
                <dt>Tipo</dt>
                <dd>TXT</dd>
                <dt>Nome</dt>
                <dd>
                  <code>{request.txtName}</code>
                </dd>
                <dt>Valor</dt>
                <dd>
                  <code>{request.txtValue}</code>
                </dd>
              </dl>
            </>
          ) : null}
          {request.mode === "connect" && request.cnameTarget && needsSetup ? (
            <>
              <p>
                {request.state === "awaiting_tls"
                  ? "Adicione o CNAME no DNS atual. A ativação será concluída quando DNS e HTTPS estiverem disponíveis."
                  : "Use um subdomínio, como www ou clinica. Configure o CNAME depois que a Cloudflare preparar o endereço."}
              </p>
              <dl>
                <dt>Tipo</dt>
                <dd>CNAME</dd>
                <dt>Nome</dt>
                <dd>
                  <code>{request.hostname}</code>
                </dd>
                <dt>Destino</dt>
                <dd>
                  <code>{request.cnameTarget}</code>
                </dd>
              </dl>
            </>
          ) : null}
          {request.nameservers.length > 0 && needsSetup ? (
            <>
              <p>
                Importe e confira os registros do site e do e-mail na
                Cloudflare. Depois, substitua os nameservers no registrador do
                domínio pelos abaixo.
              </p>
              <ul aria-label="Nameservers atribuídos">
                {request.nameservers.map((server) => (
                  <li key={server}>
                    <code>{server}</code>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {editable && needsSetup && request.mode !== "register" ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void change(() => api(path + "/verify", "POST"))}
            >
              Verificar DNS
            </Button>
          ) : null}
          {editable ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void change(() => api(path, "DELETE"))}
            >
              Retirar solicitação
            </Button>
          ) : null}
        </section>
      ) : null}
      {!current.pending &&
      !current.error &&
      editable &&
      (!request || request.state === "expired") ? (
        <form aria-label="Nova solicitação de domínio" onSubmit={start}>
          <Field label="Como quer configurar o domínio?" required>
            {(control) => (
              <Select
                {...control}
                value={mode}
                onChange={(event) => setMode(event.target.value)}
              >
                <option value="connect">
                  Usar meu domínio e manter o DNS atual
                </option>
                <option value="migrate">
                  Usar meu domínio e migrar o DNS para a Cloudflare
                </option>
                <option value="register">
                  Solicitar cotação de um domínio novo
                </option>
              </Select>
            )}
          </Field>
          <Field
            label={
              mode === "register" ? "Domínio desejado" : "Endereço do site"
            }
            required
          >
            {(control) => (
              <Input {...control} name="hostname" maxLength={240} required />
            )}
          </Field>
          {mode === "migrate" ? (
            <Field
              label="Domínio que contém os registros DNS"
              hint="Exemplo: use exemplo.com para o site www.exemplo.com."
              required
            >
              {(control) => (
                <Input {...control} name="zone" maxLength={240} required />
              )}
            </Field>
          ) : null}
          <Button type="submit" loading={busy}>
            {mode === "register" ? "Solicitar cotação" : "Gerar instruções"}
          </Button>
        </form>
      ) : null}
    </Card>
  );
}
