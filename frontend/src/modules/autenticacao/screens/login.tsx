"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, PublicShell } from "@/design-system";
import { api } from "@/shared/api";
import { ActionForm, field, text } from "@/shared/forms";
import { email, password } from "../model/fields";

type Challenge = {
  challenge: string;
  enrollment: boolean;
  secret: string | null;
  uri: string | null;
};

export function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<Challenge>();
  const [codes, setCodes] = useState<string[]>([]);
  return (
    <PublicShell>
      <h1>Acessar o painel</h1>
      {codes.length ? (
        <Card title="Códigos de recuperação">
          <p>
            Guarde estes códigos em local seguro. Cada código vale uma única
            vez.
          </p>
          <ul>
            {codes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
          <button onClick={() => router.replace("/painel")}>
            Continuar para o painel
          </button>
        </Card>
      ) : challenge ? (
        <Card title="Verificação em duas etapas">
          {challenge.enrollment ? (
            <div className="notice">
              <p>
                Adicione esta chave ao seu aplicativo autenticador TOTP e
                informe o código exibido.
              </p>
              <p>
                <code>{challenge.secret}</code>
              </p>
              {challenge.uri ? (
                <a href={challenge.uri}>Abrir aplicativo autenticador</a>
              ) : null}
            </div>
          ) : (
            <p>Informe o código do aplicativo ou um código de recuperação.</p>
          )}
          <ActionForm
            fields={[
              field("code", "Código de verificação", { required: true }),
            ]}
            label="Verificar"
            onSubmit={async (data) => {
              const result = await api<{ recoveryCodes: string[] }>(
                "/auth/mfa/verify",
                "POST",
                { challenge: challenge.challenge, code: text(data, "code") },
              );
              if (result.recoveryCodes.length) setCodes(result.recoveryCodes);
              else router.replace("/painel");
            }}
          />
          <button className="secondary" onClick={() => setChallenge(undefined)}>
            Voltar ao login
          </button>
        </Card>
      ) : (
        <Card title="Entrar">
          <ActionForm
            fields={[email, password]}
            label="Entrar"
            onSubmit={async (data) => {
              const result = await api<Challenge | undefined>(
                "/auth/login",
                "POST",
                {
                  email: text(data, "email"),
                  password: text(data, "password"),
                },
              );
              if (result) setChallenge(result);
              else router.replace("/painel");
            }}
          />
          <Link href="/recuperar-acesso">Esqueci minha senha</Link>
        </Card>
      )}
    </PublicShell>
  );
}
