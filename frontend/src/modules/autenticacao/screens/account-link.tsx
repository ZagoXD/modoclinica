"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, PublicShell } from "@/design-system";
import { api } from "@/shared/api";
import { ActionForm, field, text } from "@/shared/forms";
import { email, password } from "../model/fields";

export function AccountLink({
  purpose,
}: {
  purpose: "recovery" | "reset" | "invite";
}) {
  const [success, setSuccess] = useState(false);
  const recovery = purpose === "recovery";
  const title = recovery
    ? "Recuperar acesso"
    : purpose === "reset"
      ? "Redefinir senha"
      : "Aceitar convite";
  return (
    <PublicShell>
      <h1>{title}</h1>
      <Card title={recovery ? "Solicitar link" : "Definir senha"}>
        {success ? (
          <p role="status">
            {recovery
              ? "Se a conta estiver cadastrada, o link será enviado ao e-mail informado."
              : "Senha definida. Você já pode entrar."}
          </p>
        ) : (
          <ActionForm
            fields={
              recovery
                ? [email]
                : [
                    password,
                    field("confirmation", "Confirmar senha", {
                      type: "password",
                      required: true,
                    }),
                  ]
            }
            label={recovery ? "Enviar link" : "Salvar senha"}
            onSubmit={async (data) => {
              if (recovery)
                await api("/auth/recover", "POST", {
                  email: text(data, "email"),
                });
              else {
                const token = new URL(window.location.href).searchParams.get(
                  "token",
                );
                if (!token) throw new Error("Abra o link recebido por e-mail.");
                await api(
                  purpose === "reset" ? "/auth/reset" : "/auth/accept-invite",
                  "POST",
                  {
                    token,
                    password: text(data, "password"),
                    confirmation: text(data, "confirmation"),
                  },
                );
                window.history.replaceState(null, "", window.location.pathname);
              }
              setSuccess(true);
            }}
          />
        )}
        <Link href="/login">Voltar ao login</Link>
      </Card>
    </PublicShell>
  );
}
