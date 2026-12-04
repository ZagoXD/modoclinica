"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, money, type Plan } from "@/lib/modo-api";
import {
  ActionForm,
  Card,
  Fault,
  Items,
  Wait,
  field,
  text,
  useResource,
} from "./common";

const email = field("email", "E-mail", { type: "email", required: true });
const password = field("password", "Senha", {
  type: "password",
  required: true,
});

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="frame top-row">
          <Link className="brand" href="/">
            Modo Clínica
          </Link>
          <nav aria-label="Site">
            <Link href="/#planos">Planos</Link>
            <Link href="/#faq">Perguntas</Link>
            <Link href="/login">Acessar</Link>
          </nav>
        </div>
      </header>
      <main id="conteudo" className="frame page">
        {children}
      </main>
      <footer className="frame footer">
        <Link href="/privacidade">Privacidade</Link>
        <Link href="/termos">Termos do piloto</Link>
      </footer>
    </>
  );
}

export function Commercial() {
  const plans = useResource<Plan[]>("/plans");
  const [protocol, setProtocol] = useState("");
  return (
    <PublicShell>
      <section className="hero">
        <h1>Gestão para clínicas odontológicas</h1>
        <p>
          Organize agenda, equipe, pacientes, procedimentos e preços em um
          painel para a rotina da clínica.
        </p>
        <div className="actions">
          <Link className="button" href="/login">
            Acessar painel
          </Link>
          <a href="#interesse">Tenho interesse</a>
        </div>
      </section>
      <section id="planos">
        <h2>Planos do piloto</h2>
        <p>Preços para referência. O piloto opera com assinatura simulada.</p>
        {plans.pending ? <Wait /> : null}
        <Fault error={plans.error} />
        <Items items={plans.data}>
          {(rows) => (
            <div className="grid">
              {rows.map((plan) => (
                <Card key={plan.code} title={plan.name}>
                  <p>
                    <strong>{money(plan.monthlyBrl)}</strong> por mês
                  </p>
                  <p>
                    {plan.dentists} dentistas · {plan.units} unidades ·{" "}
                    {plan.logins} acessos
                  </p>
                </Card>
              ))}
            </div>
          )}
        </Items>
      </section>
      <section id="interesse">
        <Card title="Registrar interesse">
          <ActionForm
            reset
            label="Enviar interesse"
            fields={[
              field("name", "Seu nome", { required: true }),
              field("clinic", "Clínica", { required: true }),
              email,
            ]}
            onSubmit={async (data) => {
              setProtocol("");
              const result = await api<{ protocol: string }>(
                "/interests",
                "POST",
                {
                  name: text(data, "name"),
                  clinic: text(data, "clinic"),
                  email: text(data, "email"),
                },
              );
              setProtocol(result.protocol);
            }}
          />
          {protocol ? (
            <p role="status">
              Interesse recebido. Protocolo <code>{protocol}</code>.
            </p>
          ) : null}
        </Card>
      </section>
      <section id="faq">
        <h2>Perguntas frequentes</h2>
        <details>
          <summary>Quem agenda a consulta?</summary>
          <p>
            A recepção registra a consulta após o contato do paciente com a
            clínica.
          </p>
        </details>
        <details>
          <summary>O que está incluído?</summary>
          <p>
            Agenda, cadastros, catálogo, convênios, preços e histórico
            operacional. O piloto usa dados sintéticos.
          </p>
        </details>
      </section>
    </PublicShell>
  );
}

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
