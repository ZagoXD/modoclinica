import { FormEvent } from "react";

import { ActionButton } from "@/components/atoms/action-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { MetricCard } from "@/components/molecules/metric-card";

export function LoginScreen({
  loginForm,
  setLoginForm,
  handleLogin,
  error,
  success,
}: {
  loginForm: { email: string; password: string };
  setLoginForm: React.Dispatch<
    React.SetStateAction<{ email: string; password: string }>
  >;
  handleLogin: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  error: string;
  success: string;
}) {
  return (
    <main className="relative min-h-screen overflow-hidden px-6 py-10 lg:px-12">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-6xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <section
          aria-labelledby="landing-title"
          className="rounded-[36px] border border-white/50 bg-[rgba(255,250,242,0.78)] p-8 shadow-[var(--shadow)] backdrop-blur md:p-12"
        >
          <header>
            <p className="text-sm font-semibold text-[var(--accent)]">
              Modo Clínica
            </p>
            <h1
              id="landing-title"
              className="mt-6 max-w-3xl font-[var(--font-serif)] text-5xl leading-tight text-[var(--foreground)] md:text-6xl"
            >
              Gestão odontológica com foco em agenda, atendimento e operação
              clínica.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-[var(--muted)]">
              Centralize a rotina da recepção, o cadastro de pacientes, a
              organização da equipe e o acompanhamento dos atendimentos em um
              painel desenhado para o dia a dia da clínica.
            </p>
          </header>

          <section
            className="mt-8 grid gap-4 md:grid-cols-3"
            aria-label="Destaques da plataforma"
          >
            <MetricCard
              label="Agenda"
              value="Em tempo real"
              tone="text-[var(--accent)]"
            />
            <MetricCard
              label="Pacientes"
              value="Histórico centralizado"
              tone="text-[var(--foreground)]"
            />
            <MetricCard
              label="Equipe"
              value="Rotina integrada"
              tone="text-[var(--warning)]"
            />
          </section>
        </section>

        <section
          aria-labelledby="login-title"
          className="rounded-[36px] border border-white/50 bg-[rgba(255,252,247,0.94)] p-8 shadow-[var(--shadow)] backdrop-blur"
        >
          <header className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
              Acesso ao painel
            </p>
            <h2
              id="login-title"
              className="mt-3 font-[var(--font-serif)] text-3xl text-[var(--foreground)]"
            >
              Entrar na plataforma
            </h2>
          </header>

          <form className="space-y-4" onSubmit={handleLogin}>
            <Label>
              Email
              <Input
                value={loginForm.email}
                onChange={(event) =>
                  setLoginForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                placeholder="admin@sorrisoprime.com"
              />
            </Label>
            <Label>
              Senha
              <Input
                type="password"
                value={loginForm.password}
                onChange={(event) =>
                  setLoginForm((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
                placeholder="********"
              />
            </Label>
            <ActionButton type="submit" variant="primary">
              Entrar
            </ActionButton>
          </form>

          {error ? <p className="mt-4 text-sm text-rose-700">{error}</p> : null}
          {success ? (
            <p className="mt-4 text-sm text-emerald-700">{success}</p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
