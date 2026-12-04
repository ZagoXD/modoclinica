"use client";

import { useState } from "react";
import { Card, Fault, Items, Wait } from "@/design-system";
import { api, type Entity, useResource } from "@/shared/api";
import {
  ActionForm,
  checked,
  choices,
  email,
  field,
  number,
  required,
  selected,
  text,
} from "@/shared/forms";
import { dateTime } from "@/shared/lib";

type Audit = {
  id: number;
  actorId: string | null;
  action: string;
  objectId: string | null;
  createdAt: string;
};
type Protocol = {
  id: string;
  kind: string;
  status: string;
  resolution: string | null;
  createdAt: string;
};
type Grant = {
  id: string;
  ticket: string;
  purpose: string;
  expiresAt: string;
  revokedAt: string | null;
};

const requestKinds = {
  access: "Acesso aos dados",
  correction: "Correção",
  retention: "Retenção ou descarte",
};
const requestStates: Record<string, string> = {
  open: "Aberto",
  verified: "Identidade verificada",
  resolved: "Encerrado",
};

function ProtocolActions({
  request,
  reload,
}: {
  request: Protocol;
  reload: () => void;
}) {
  const path = "/privacy/requests/" + request.id;
  const [prepared, setPrepared] = useState(false);
  return (
    <div className="detail">
      <h3>Protocolo {request.id}</h3>
      {request.resolution ? <p>{request.resolution}</p> : null}
      {request.status === "open" ? (
        <ActionForm
          label="Verificar identidade"
          fields={[
            field("verified", "Identidade ou representação conferida", {
              type: "checkbox",
              required: true,
            }),
          ]}
          onSubmit={async (data) => {
            await api(path + "/verify", "POST", {
              identityVerified: checked(data, "verified"),
            });
            reload();
          }}
        />
      ) : null}
      {request.status === "verified" ? (
        <>
          {request.kind === "access" ? (
            <div className="actions">
              <ActionForm
                label="Preparar exportação"
                fields={[]}
                onSubmit={async () => {
                  await api(path + "/export", "POST");
                  setPrepared(true);
                }}
              />
              {prepared ? (
                <ActionForm
                  label="Baixar exportação"
                  fields={[]}
                  onSubmit={async () => {
                    const result = await api<object>(
                      path + "/download",
                      "POST",
                    );
                    const url = URL.createObjectURL(
                      new Blob([JSON.stringify(result, null, 2)], {
                        type: "application/json",
                      }),
                    );
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = "exportacao-" + request.id + ".json";
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setPrepared(false);
                  }}
                />
              ) : null}
            </div>
          ) : null}
          <ActionForm
            label="Encerrar protocolo"
            fields={[
              field("resolution", "Desfecho", {
                type: "textarea",
                required: true,
              }),
            ]}
            onSubmit={async (data) => {
              await api(path + "/resolve", "POST", {
                resolution: text(data, "resolution"),
              });
              reload();
            }}
          />
        </>
      ) : null}
    </div>
  );
}

export function Governance({
  zone,
  writable,
}: {
  zone: string;
  writable: boolean;
}) {
  const protocols = useResource<Protocol[]>("/privacy/requests");
  const grants = useResource<Grant[]>("/clinic/support-grants");
  const audit = useResource<Audit[]>("/clinic/audit");
  const [search, setSearch] = useState("");
  const patients = useResource<Entity[]>(search ? "/patients/search" : null, {
    search,
  });
  const [id, setId] = useState("");
  const request = protocols.data?.find((row) => row.id === id);
  return (
    <>
      <Card title="Pedidos de titulares">
        {protocols.pending ? <Wait /> : null}
        <Fault error={protocols.error ?? patients.error} />
        <Items items={protocols.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <button className="link-button" onClick={() => setId(row.id)}>
                    {requestKinds[row.kind as keyof typeof requestKinds]}
                  </button>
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
        {patients.pending ? <Wait /> : null}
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
                const result = await api<{ id: string }>(
                  "/privacy/requests",
                  "POST",
                  {
                    kind: text(data, "kind"),
                    patientIds: selected(data, "patientIds"),
                  },
                );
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
        {grants.pending ? <Wait /> : null}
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
                        await api(
                          "/clinic/support-grants/" + grant.id + "/revoke",
                          "POST",
                        );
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
              await api("/clinic/support-grants", "POST", {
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
        {audit.pending ? <Wait /> : null}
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
