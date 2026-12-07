"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button, Fault, Field, Input, SkeletonText } from "@/design-system";
import { api, ApiError, type ApiSchema, useResource } from "@/shared/api";

const path = "/clinic/site/registrar";
type Option = ApiSchema<"RegistrarOption">;
type Order = ApiSchema<"RegistrarOrder">;

const contactFields = [
  ["name", "Nome do titular"],
  ["organization", "Clínica ou organização"],
  ["email", "E-mail do titular"],
  ["phone", "Telefone do titular"],
  ["street", "Endereço completo"],
  ["city", "Cidade"],
  ["state", "UF"],
  ["postalCode", "CEP"],
] as const;

const status: Record<string, string> = {
  pending: "Registro em andamento na Cloudflare.",
  action_required:
    "O registrador exige uma ação. Confira o e-mail do titular e verifique novamente.",
  registered: "Domínio registrado. Aguardando DNS e HTTPS.",
  linked: "Domínio registrado e vinculado. Publique o site no editor.",
  failed: "A Cloudflare recusou o registro. Consulte uma nova cotação.",
};

function usd(amount: number | string) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
  }).format(Number(amount));
}

export function DomainRegistrar({
  hostname,
  editable,
  onLinked,
}: {
  hostname: string;
  editable: boolean;
  onLinked: () => void;
}) {
  const order = useResource<Order | undefined>(path + "/order");
  const canQuote = order.data === undefined || order.data.state === "failed";
  const quotes = useResource<Option[]>(
    !order.pending && !order.error && canQuote
      ? `${path}/quote?hostname=${encodeURIComponent(hostname)}`
      : null,
  );
  const [selected, setSelected] = useState<Option>();
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const current = order.data;
  const reload = order.reload;
  const firstCheck = useRef(true);

  useEffect(() => {
    if (
      !editable ||
      busy ||
      error ||
      (current?.state !== "pending" && current?.state !== "registered")
    )
      return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        firstCheck.current = false;
        void api<Order>(
          path + "/order/refresh",
          "POST",
          undefined,
          controller.signal,
        )
          .then((result) => {
            reload();
            if (result.state === "linked") onLinked();
          })
          .catch((cause: Error) => {
            if (!controller.signal.aborted) setError(cause);
          });
      },
      firstCheck.current ? 750 : 15_000,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [busy, current, editable, error, onLinked, reload]);

  async function change(route: string, body?: object) {
    setBusy(true);
    setError(undefined);
    try {
      const result = await api<Order>(route, "POST", body);
      setSelected(undefined);
      order.reload();
      if (result.state === "linked") onLinked();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }

  function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected?.pricing) return;
    const contact = Object.fromEntries(new FormData(event.currentTarget));
    void change(path + "/order", {
      hostname: selected.name,
      registrationUsd: Number(selected.pricing.registration_cost),
      renewalUsd: Number(selected.pricing.renewal_cost),
      contact,
    });
  }

  return (
    <section aria-label="Cotação de registro na Cloudflare">
      <Fault error={error ?? order.error ?? quotes.error} />
      {error instanceof ApiError &&
      error.details.code === "billing_upgrade_required" ? (
        <Link href="/painel#assinatura">Ver planos e assinatura</Link>
      ) : null}
      {current ? (
        <p role="status">
          {current.hostname} · {status[current.state]}
        </p>
      ) : null}
      {current &&
      ["pending", "action_required", "registered"].includes(current.state) &&
      editable ? (
        <Button
          variant="secondary"
          loading={busy}
          onClick={() => void change(path + "/order/refresh")}
        >
          Verificar registro e HTTPS
        </Button>
      ) : null}
      {order.pending || quotes.pending ? <SkeletonText /> : null}
      {order.error ? (
        <Button onClick={order.reload}>Recarregar registro</Button>
      ) : null}
      {canQuote && (quotes.error || quotes.data) ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setSelected(undefined);
            setError(undefined);
            quotes.reload();
          }}
        >
          Atualizar cotação
        </Button>
      ) : null}
      {canQuote && quotes.data ? (
        <ul aria-label="Opções de domínio">
          {quotes.data.map((option) => (
            <li key={option.name}>
              <h4>{option.name}</h4>
              {option.registrable && option.pricing ? (
                <>
                  <p>
                    {usd(option.pricing.registration_cost)} no registro ·{" "}
                    {usd(option.pricing.renewal_cost)} na renovação anual
                  </p>
                  {editable ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setSelected(option)}
                    >
                      Selecionar {option.name}
                    </Button>
                  ) : null}
                </>
              ) : (
                <p>
                  {option.reason?.startsWith("extension_")
                    ? "Extensão indisponível para registro pelo painel."
                    : "Indisponível para registro."}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {canQuote && quotes.data?.length === 0 ? (
        <p>Nenhum domínio disponível para esta busca.</p>
      ) : null}
      {selected?.pricing && canQuote ? (
        <form aria-label="Confirmar registro de domínio" onSubmit={buy}>
          <h4>
            Registrar {selected.name} por{" "}
            {usd(selected.pricing.registration_cost)}
          </h4>
          <p>
            Os dados do titular serão enviados à Cloudflare para o registro. A
            renovação automática fica desativada.
          </p>
          {contactFields.map(([name, label]) => (
            <Field
              key={name}
              label={label}
              required={name !== "organization"}
              hint={name === "phone" ? "Formato +55.DDDNUMERO." : undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  name={name}
                  type={name === "email" ? "email" : "text"}
                />
              )}
            </Field>
          ))}
          <Button type="submit" loading={busy}>
            Confirmar compra do domínio
          </Button>
        </form>
      ) : null}
    </section>
  );
}
