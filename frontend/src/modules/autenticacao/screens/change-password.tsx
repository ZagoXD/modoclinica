"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Card } from "@/design-system";
import { ActionForm, field, text } from "@/shared/forms";
import { changePassword } from "../api/account";

const fields = [
  field("currentPassword", "Senha atual", { type: "password", required: true }),
  field("password", "Nova senha", { type: "password", required: true }),
  field("confirmation", "Confirme a nova senha", {
    type: "password",
    required: true,
  }),
];

export function ChangePassword() {
  const [complete, setComplete] = useState(false);
  return (
    <Card title="Alterar senha">
      {complete ? (
        <>
          <Alert tone="success">
            Senha alterada. Entre novamente para continuar.
          </Alert>
          <Link href="/login">Ir para o login</Link>
        </>
      ) : (
        <ActionForm
          fields={fields}
          label="Alterar senha"
          onSubmit={async (data) => {
            await changePassword({
              currentPassword: text(data, "currentPassword"),
              password: text(data, "password"),
              confirmation: text(data, "confirmation"),
            });
            setComplete(true);
          }}
        />
      )}
    </Card>
  );
}
