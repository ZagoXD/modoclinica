"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AccessShell, Button, Card } from "@/design-system";
import type { ApiSchema } from "@/shared/api";
import { ActionForm, field, text } from "@/shared/forms";
import { startSession } from "../api/account";
import { email, password } from "../model/fields";
import { Verification } from "../ui/verification";

export function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<ApiSchema<"MfaChallenge">>();
  const [codes, setCodes] = useState<string[]>([]);
  const openPanel = () => router.replace("/painel");
  return (
    <AccessShell>
      <div className="access-screen">
        <h1>Acessar o painel</h1>
        <p>Entre com o e-mail e a senha cadastrados pela sua clínica.</p>
        {/* A chave refaz a entrada animada a cada etapa do acesso. */}
        <div
          className="access-step"
          key={codes.length ? "codes" : challenge ? "mfa" : "login"}
        >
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
              <Button onClick={openPanel}>Continuar para o painel</Button>
            </Card>
          ) : challenge ? (
            <Verification
              challenge={challenge}
              onBack={() => setChallenge(undefined)}
              onVerified={(codes) => {
                if (codes.length) setCodes(codes);
                else openPanel();
              }}
            />
          ) : (
            <>
              <ActionForm
                title="Entrar"
                fields={[
                  email,
                  password,
                  field("remember", "Manter conectado", { type: "checkbox" }),
                ]}
                label="Entrar"
                onSubmit={async (data) => {
                  const result = await startSession(
                    text(data, "email"),
                    text(data, "password"),
                    data.has("remember"),
                  );
                  if (result) setChallenge(result);
                  else openPanel();
                }}
              />
              <p className="access-switch">
                Esqueceu a senha?{" "}
                <Link href="/recuperar-acesso">Recuperar acesso</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </AccessShell>
  );
}
