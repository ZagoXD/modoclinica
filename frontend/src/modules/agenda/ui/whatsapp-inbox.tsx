"use client";

import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Fault,
  Items,
  SkeletonText,
} from "@/design-system";
import { api, type Actor, type ApiSchema, useResource } from "@/shared/api";

const inboxPath = "/clinic/whatsapp/inbox";
const pageSize = 50;

export function WhatsAppInboxPanel({
  actor,
  writable,
  zone,
}: {
  actor: Actor;
  writable: boolean;
  zone: string;
}) {
  if (actor.role !== "admin" && actor.role !== "reception") return null;
  return (
    <Inbox
      key={actor.id + ":" + actor.clinicId}
      writable={writable}
      zone={zone}
    />
  );
}

function Inbox({ writable, zone }: { writable: boolean; zone: string }) {
  const [offset, setOffset] = useState(0);
  const [resolving, setResolving] = useState<string>();
  const [error, setError] = useState<Error>();
  const [resolved, setResolved] = useState(false);
  const inbox = useResource<ApiSchema<"WhatsAppInboxItem">[]>(
    inboxPath + "?offset=" + offset,
  );
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: zone,
  });

  async function resolve(id: string, count: number) {
    setResolving(id);
    setError(undefined);
    setResolved(false);
    try {
      await api<void>(
        inboxPath + "/" + encodeURIComponent(id) + "/resolve",
        "PUT",
      );
      setResolved(true);
      if (offset > 0 && count === 1) setOffset(offset - pageSize);
      else inbox.reload();
    } catch {
      setError(
        new Error("Não foi possível resolver a mensagem. Tente novamente."),
      );
    } finally {
      setResolving(undefined);
    }
  }

  function changePage(value: number) {
    setError(undefined);
    setResolved(false);
    setOffset(value);
  }

  return (
    <Card title="Caixa de WhatsApp">
      {inbox.pending ? (
        <SkeletonText label="Carregando mensagens de WhatsApp" />
      ) : null}
      <Fault error={error ?? inbox.error} />
      {inbox.error ? (
        <Button variant="secondary" onClick={inbox.reload}>
          Tentar carregar novamente
        </Button>
      ) : null}
      {resolved ? (
        <Alert tone="success">Mensagem marcada como resolvida.</Alert>
      ) : null}
      <Items items={inbox.data} empty="Nenhuma mensagem pendente.">
        {(rows) => (
          <ul className="records">
            {rows.map((item) => (
              <li key={item.id}>
                <span>{item.phone}</span>
                <time dateTime={item.receivedAt}>
                  {date.format(new Date(item.receivedAt))}
                </time>
                {item.kind === "confirmation_review" ? (
                  <Badge tone="warning">Confirmação a revisar</Badge>
                ) : null}
                {item.body ? (
                  <p
                    style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
                  >
                    {item.body}
                  </p>
                ) : null}
                {writable ? (
                  <Button
                    variant="secondary"
                    disabled={resolving !== undefined}
                    loading={resolving === item.id}
                    onClick={() => void resolve(item.id, rows.length)}
                  >
                    Resolver
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {offset > 0 ? (
        <Button
          variant="ghost"
          disabled={resolving !== undefined}
          onClick={() => changePage(offset - pageSize)}
        >
          Mensagens anteriores
        </Button>
      ) : null}
      {inbox.data?.length === pageSize ? (
        <Button
          variant="ghost"
          disabled={resolving !== undefined}
          onClick={() => changePage(offset + pageSize)}
        >
          Próximas mensagens
        </Button>
      ) : null}
    </Card>
  );
}
