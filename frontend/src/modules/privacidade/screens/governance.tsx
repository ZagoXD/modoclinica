"use client";

import { useState } from "react";
import { Button, Card, Fault, Items, SkeletonText } from "@/design-system";
import {
  ActionForm,
  choices,
  email,
  field,
  number,
  required,
  selected,
  text,
} from "@/shared/forms";
import { dateTime } from "@/shared/lib";
import {
  grantSupport,
  openProtocol,
  revokeSupport,
  useGovernance,
} from "../api/governance";
import { requestKinds, requestStates } from "../model/protocols";
import { ProtocolActions } from "../ui/protocol-actions";

export function Governance({
  zone,
  writable,
}: {
  zone: string;
  writable: boolean;
}) {
  const [search, setSearch] = useState("");
  const { protocols, grants, audit, patients } = useGovernance(search);
  const [id, setId] = useState("");
  const request = protocols.data?.find((row) => row.id === id);
  return (
    <>
      <Card title="Pedidos de titulares">
        {protocols.pending ? <SkeletonText /> : null}
        <Fault error={protocols.error ?? patients.error} />
        <Items items={protocols.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <Button variant="ghost" onClick={() => setId(row.id)}>
                    {requestKinds[row.kind as keyof typeof requestKinds]}
                  </Button>
                  <small>
                    {requestStates[row.status]} ·{" "}
                    {dateTime(row.createdAt, zone)}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <ActionForm
          label="Buscar cadastros do titular"
          fields={[required("search", "Nome ou CPF do titular")]}
          onSubmit={async (data) => {
            setSearch(text(data, "search"));
          }}
        />
        {patients.pending ? <SkeletonText /> : null}
        <Items
          items={patients.data}
          empty="Nenhum cadastro corresponde à busca."
        >
          {(rows) => (
            <ActionForm
              label="Abrir protocolo"
              fields={[
                field("kind", "Tipo de pedido", {
                  options: choices(requestKinds),
                  required: true,
                }),
                field("patientIds", "Cadastros do titular", {
                  options: rows.map((row) => ({
                    value: row.id,
                    label: row.name + " · " + row.id.slice(0, 8),
                  })),
                  multiple: true,
                  required: true,
                }),
              ]}
              onSubmit={async (data) => {
                const result = await openProtocol({
                  kind: text(data, "kind"),
                  patientIds: selected(data, "patientIds"),
                });
                setId(result.id);
                protocols.reload();
                audit.reload();
              }}
            />
          )}
        </Items>
        {request ? (
          <ProtocolActions
            key={request.id}
            request={request}
            reload={() => {
              protocols.reload();
              audit.reload();
            }}
          />
        ) : null}
      </Card>
      <Card title="Concessões de suporte">
        {grants.pending ? <SkeletonText /> : null}
        <Fault error={grants.error} />
        <Items items={grants.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((grant) => (
                <li key={grant.id}>
                  <span>
                    {grant.ticket} · {grant.purpose}
                  </span>
                  <small>
                    {grant.revokedAt
                      ? "Revogada"
                      : "Expira em " + dateTime(grant.expiresAt, zone)}
                  </small>
                  {!grant.revokedAt ? (
                    <ActionForm
                      fields={[]}
                      label={"Revogar " + grant.ticket}
                      onSubmit={async () => {
                        await revokeSupport(grant.id);
                        grants.reload();
                        audit.reload();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Items>
        {writable ? (
          <ActionForm
            label="Conceder suporte"
            fields={[
              email("operatorEmail", "E-mail do operador"),
              required("ticket", "Ticket"),
              required("purpose", "Finalidade"),
              field("minutes", "Minutos", {
                type: "number",
                initial: 30,
                min: 1,
                max: 240,
                required: true,
              }),
            ]}
            onSubmit={async (data) => {
              await grantSupport({
                operatorEmail: text(data, "operatorEmail"),
                ticket: text(data, "ticket"),
                purpose: text(data, "purpose"),
                minutes: number(data, "minutes"),
              });
              grants.reload();
              audit.reload();
            }}
          />
        ) : null}
      </Card>
      <Card title="Trilha de auditoria">
        {audit.pending ? <SkeletonText /> : null}
        <Fault error={audit.error} />
        <Items items={audit.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <span>{row.action}</span>
                  <small>
                    {dateTime(row.createdAt, zone)} · {row.actorId ?? "Sistema"}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
      </Card>
    </>
  );
}
