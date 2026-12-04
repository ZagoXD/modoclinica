"use client";

import { useState } from "react";
import {
  api,
  dateTime,
  money,
  statuses,
  type Billing,
  type Entity,
  type Plan,
  type Role,
} from "@/lib/modo-api";
import {
  ActionForm,
  Card,
  Fault,
  Items,
  Wait,
  checked,
  choices,
  field,
  nullable,
  number,
  options,
  selected,
  text,
  useResource,
} from "./common";

type User = {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  active: boolean;
  notesAccess: boolean;
  pendingInvite: boolean;
};
type Clinic = Entity & { slug: string; state: string; plan: string };
type Interest = Entity & { clinic: string; email: string; createdAt: string };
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

export const roleLabels = {
  admin: "Administração",
  reception: "Recepção",
  dentist: "Dentista",
  operator: "Operação da plataforma",
};
const planChoices = choices({ solo: "Solo", clinic: "Clínica" });
const required = (name: string, label: string) =>
  field(name, label, { required: true });
const email = (name: string, label: string) =>
  field(name, label, { type: "email", required: true });

export function Access({ writable }: { writable: boolean }) {
  const users = useResource<User[]>("/clinic/users");
  const [id, setId] = useState("");
  const user = users.data?.find((account) => account.id === id);
  return (
    <Card title="Acessos da clínica">
      {users.pending ? <Wait /> : null}
      <Fault error={users.error} />
      <Items items={users.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((row) => (
              <li key={row.id}>
                <button className="link-button" onClick={() => setId(row.id)}>
                  {row.displayName}
                </button>
                <small>
                  {row.email} · {roleLabels[row.role]} ·{" "}
                  {row.pendingInvite
                    ? "Convite pendente"
                    : row.active
                      ? "Ativo"
                      : "Inativo"}
                </small>
              </li>
            ))}
          </ul>
        )}
      </Items>
      {writable ? (
        <div className="grid">
          <ActionForm
            label="Convidar usuário"
            reset
            fields={[
              required("name", "Nome do convidado"),
              email("email", "E-mail do convidado"),
              field("role", "Papel", {
                options: choices({
                  reception: "Recepção",
                  admin: "Administração",
                }),
                required: true,
              }),
            ]}
            onSubmit={async (data) => {
              await api("/clinic/users/invite", "POST", {
                name: text(data, "name"),
                email: text(data, "email"),
                role: text(data, "role"),
              });
              users.reload();
            }}
          />
          {user ? (
            <div key={user.id + user.active + user.notesAccess}>
              <h3>{user.displayName}</h3>
              <ActionForm
                fields={[]}
                label={user.active ? "Desativar acesso" : "Reativar acesso"}
                onSubmit={async () => {
                  await api("/clinic/users/" + user.id + "/active", "PUT", {
                    value: !user.active,
                  });
                  users.reload();
                }}
              />
              {user.pendingInvite ? (
                <ActionForm
                  fields={[]}
                  label="Reenviar convite"
                  onSubmit={async () => {
                    await api("/clinic/users/" + user.id + "/reissue", "POST");
                  }}
                />
              ) : null}
              {user.role === "reception" ? (
                <ActionForm
                  fields={[]}
                  label={
                    user.notesAccess
                      ? "Revogar acesso a notas"
                      : "Conceder acesso a notas"
                  }
                  onSubmit={async () => {
                    await api(
                      "/clinic/users/" + user.id + "/notes-access",
                      "PUT",
                      { value: !user.notesAccess },
                    );
                    users.reload();
                  }}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

export function Subscription({ allowed }: { allowed: boolean }) {
  const subscription = useResource<{
    plan: Plan;
    state: Billing;
    overdueSince: string | null;
  }>(allowed ? "/clinic/subscription" : null);
  return (
    <Card title="Plano e assinatura simulada">
      {subscription.pending ? <Wait /> : null}
      <Fault error={subscription.error} />
      {subscription.data ? (
        <>
          <p>
            {subscription.data.plan.name} ·{" "}
            {money(subscription.data.plan.monthlyBrl)} por mês ·{" "}
            {statuses[subscription.data.state.code]}
          </p>
          <p>
            {subscription.data.plan.dentists} dentistas ·{" "}
            {subscription.data.plan.units} unidades ·{" "}
            {subscription.data.plan.logins} acessos
          </p>
          {subscription.data.state.daysOverdue > 0 ? (
            <p>
              Dias em atraso na simulação: {subscription.data.state.daysOverdue}
              .
            </p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

export function Operations() {
  const clinics = useResource<Clinic[]>("/operations/clinics");
  const interests = useResource<Interest[]>("/operations/interests");
  const [diagnostic, setDiagnostic] = useState<{
    name: string;
    plan: string;
    state: string;
    timeZone: string;
  }>();
  return (
    <>
      <Card title="Clínicas do piloto">
        {clinics.pending ? <Wait /> : null}
        <Fault error={clinics.error} />
        <Items items={clinics.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <span>{row.name}</span>
                  <small>
                    {row.slug} · {row.plan} · {statuses[row.state] ?? row.state}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <ActionForm
          label="Criar clínica e convidar administrador"
          reset
          fields={[
            required("name", "Nome da nova clínica"),
            required("slug", "Identificador da clínica"),
            field("plan", "Plano da nova clínica", {
              options: planChoices,
              required: true,
            }),
            required("adminName", "Nome do administrador"),
            email("adminEmail", "E-mail do administrador"),
          ]}
          onSubmit={async (data) => {
            await api("/operations/clinics", "POST", {
              name: text(data, "name"),
              slug: text(data, "slug"),
              plan: text(data, "plan"),
              adminName: text(data, "adminName"),
              adminEmail: text(data, "adminEmail"),
            });
            clinics.reload();
          }}
        />
      </Card>
      <Card title="Simular cobrança">
        <ActionForm
          label="Aplicar simulação"
          fields={[
            field("clinic", "Clínica da simulação", {
              options: options(clinics.data),
              required: true,
            }),
            field("plan", "Alterar plano", { options: planChoices }),
            field("overdueSince", "Em atraso desde (vazio para regularizar)", {
              type: "date",
            }),
          ]}
          onSubmit={async (data) => {
            const clinic = clinics.data?.find(
              (item) => item.id === text(data, "clinic"),
            );
            if (!clinic) throw new Error("Selecione a clínica da simulação.");
            await api(
              "/operations/clinics/" + clinic.id + "/subscription",
              "PUT",
              {
                eventId: crypto.randomUUID(),
                sequence: Date.now(),
                plan: nullable(data, "plan") ?? clinic.plan,
                overdueSince: nullable(data, "overdueSince"),
              },
            );
            clinics.reload();
          }}
        />
      </Card>
      <Card title="Interesses recebidos">
        {interests.pending ? <Wait /> : null}
        <Fault error={interests.error} />
        <Items items={interests.data}>
          {(rows) => (
            <ul className="records">
              {rows.map((row) => (
                <li key={row.id}>
                  <span>
                    {row.name} · {row.clinic}
                  </span>
                  <small>{row.email}</small>
                </li>
              ))}
            </ul>
          )}
        </Items>
      </Card>
      <Card title="Diagnóstico autorizado">
        <ActionForm
          label="Consultar diagnóstico"
          fields={[
            field("clinic", "Clínica do diagnóstico", {
              required: true,
              options: options(clinics.data),
            }),
          ]}
          onSubmit={async (data) => {
            setDiagnostic(undefined);
            setDiagnostic(
              await api(
                "/operations/support/" + text(data, "clinic") + "/diagnostics",
              ),
            );
          }}
        />
        {diagnostic ? (
          <p>
            {diagnostic.name} · {diagnostic.plan} · {diagnostic.state} ·{" "}
            {diagnostic.timeZone}
          </p>
        ) : null}
      </Card>
    </>
  );
}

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
