"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Fault,
  FormDialog,
  Icon,
  Items,
  SkeletonText,
  StatusBadge,
  Toast,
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
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState(0);
  const user = users.data?.find((account) => account.id === id);
  return (
    <Card
      title="Acessos da clínica"
      actions={
        writable ? (
          <Button size="sm" onClick={() => setInviting(true)}>
            <Icon name="mais" />
            Convidar usuário
          </Button>
        ) : undefined
      }
    >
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
        <>
          <FormDialog
            open={inviting}
            onClose={() => setInviting(false)}
            title="Convidar usuário"
            description="A pessoa recebe um e-mail para criar a senha e entrar no painel."
          >
            <ActionForm
              label="Enviar convite"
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
                setInviting(false);
                setInvited((count) => count + 1);
              }}
            />
          </FormDialog>
          {invited ? (
            <Toast key={invited} onDone={() => setInvited(0)}>
              Convite enviado.
            </Toast>
          ) : null}
          {user ? (
            <div className="detail">
              <UserActions
                key={user.id + user.active + user.notesAccess}
                user={user}
                reload={users.reload}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
