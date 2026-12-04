"use client";

import { useState } from "react";
import { Card, Fault, Items, Wait } from "@/design-system";
import { api, type Role, useResource } from "@/shared/api";
import { roleLabels } from "@/shared/auth";
import {
  ActionForm,
  choices,
  email,
  field,
  required,
  text,
} from "@/shared/forms";

type User = {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  active: boolean;
  notesAccess: boolean;
  pendingInvite: boolean;
};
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
