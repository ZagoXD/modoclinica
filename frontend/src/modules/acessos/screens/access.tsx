"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Fault,
  Items,
  SkeletonText,
  StatusBadge,
} from "@/design-system";
import { inviteUser, useUsers } from "../api/access";
import { roleLabels } from "@/shared/auth";
import {
  ActionForm,
  choices,
  email,
  field,
  required,
  text,
} from "@/shared/forms";

import { accessStatus } from "../model/users";
import { UserActions } from "../ui/user-actions";

export function Access({ writable }: { writable: boolean }) {
  const users = useUsers();
  const [id, setId] = useState("");
  const user = users.data?.find((account) => account.id === id);
  return (
    <Card title="Acessos da clínica">
      {users.pending ? <SkeletonText /> : null}
      <Fault error={users.error} />
      <Items items={users.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((row) => (
              <li key={row.id}>
                <Button variant="ghost" onClick={() => setId(row.id)}>
                  {row.displayName}
                </Button>
                <small>
                  {row.email} · {roleLabels[row.role]}
                </small>
                {accessStatus(row) === "pending" ? (
                  <Badge tone="warning">Convite pendente</Badge>
                ) : (
                  <StatusBadge status={accessStatus(row)} />
                )}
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
              await inviteUser({
                name: text(data, "name"),
                email: text(data, "email"),
                role: text(data, "role"),
              });
              users.reload();
            }}
          />
          {user ? (
            <UserActions
              key={user.id + user.active + user.notesAccess}
              user={user}
              reload={users.reload}
            />
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
