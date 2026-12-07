"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AccessShell, Alert } from "@/design-system";
import { ActionForm, field, text } from "@/shared/forms";
import { recoverAccount, setAccountPassword } from "../api/account";
import { accountLinks, accountToken } from "../model/account-link";
import { email, password } from "../model/fields";

export function AccountLink({
  purpose,
}: {
  purpose: "recovery" | "reset" | "invite";
}) {
  const [success, setSuccess] = useState(false);
  const recovery = purpose === "recovery";
  const title = recovery ? "Recuperar acesso" : accountLinks[purpose].title;

  useEffect(() => {
    if (recovery) return;
    // Opening another emailed link can change only the fragment in this tab.
    const resetForm = () => setSuccess(false);
    window.addEventListener("hashchange", resetForm);
    return () => window.removeEventListener("hashchange", resetForm);
  }, [recovery]);

  return (
    <AccessShell>
      <div className="access-screen">
        <h1>{title}</h1>
        <p>
          {recovery
            ? "Informe o e-mail da sua conta. Enviamos um link para criar uma nova senha."
            : "Escolha a senha que você vai usar para entrar no painel."}
        </p>
        <div className="access-step">
          {success ? (
            <Alert tone="success">
              {recovery
                ? "Se a conta estiver cadastrada, o link será enviado ao e-mail informado."
                : "Senha definida. Você já pode entrar."}
            </Alert>
          ) : (
            <ActionForm
              title={recovery ? "Solicitar link" : "Definir senha"}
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
                if (recovery) await recoverAccount(text(data, "email"));
                else {
                  await setAccountPassword(accountLinks[purpose].endpoint, {
                    token: accountToken(window.location.href),
                    password: text(data, "password"),
                    confirmation: text(data, "confirmation"),
                  });
                  window.history.replaceState(
                    null,
                    "",
                    window.location.pathname,
                  );
                }
                setSuccess(true);
              }}
            />
          )}
          <p className="access-switch">
            {recovery ? "Lembrou a senha? " : "Já tem a senha? "}
            <Link href="/login">Voltar ao login</Link>
          </p>
        </div>
      </div>
    </AccessShell>
  );
}
