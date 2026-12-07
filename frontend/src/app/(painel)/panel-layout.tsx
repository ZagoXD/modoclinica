"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  AppShell,
  Avatar,
  Button,
  Fault,
  Icon,
  Input,
  PageHeader,
  SkeletonPage,
  ThemeToggle,
  type IconName,
} from "@/design-system";
import { Operations } from "@/modules/operacao";
import {
  type Actor,
  api,
  ApiError,
  type Dashboard,
  useResource,
} from "@/shared/api";
import {
  type Area,
  areas,
  panelArea,
  panelNavigation,
  roleLabels,
  useSession,
} from "@/shared/auth";

const PanelContext = createContext<{ actor: Actor; summary: Dashboard } | null>(
  null,
);

export function useClinicPanel() {
  const context = useContext(PanelContext);
  if (!context) throw new Error("Esta tela requer uma sessão de clínica.");
  return context;
}

const icons: Record<Area, IconName> = {
  painel: "painel",
  agenda: "agenda",
  cadastros: "pacientes",
  equipe: "equipe",
  catalogo: "catalogo",
  configuracoes: "ajustes",
  acessos: "chave",
  governanca: "escudo",
  operacao: "pulso",
  conta: "conta",
};

const descriptions: Partial<Record<Area, string>> = {
  agenda: "Consultas do dia, horários livres e bloqueios da equipe.",
  cadastros: "Cadastro, contatos, notas e histórico de cada paciente.",
  equipe: "Dentistas, especialidades, unidades e horários de atendimento.",
  catalogo: "Procedimentos, convênios, planos e tabelas de preço.",
  configuracoes: "Dados da clínica, unidades e expediente.",
  acessos: "Pessoas com acesso ao painel e seus perfis.",
  governanca: "Pedidos dos titulares, exportações e registros de acesso.",
  operacao: "Clínicas do piloto, cobranças simuladas e situação da conta.",
};

function today(zone: string) {
  const text = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: zone,
  }).format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function PatientSearch() {
  const router = useRouter();
  const [term, setTerm] = useState("");
  return (
    <form
      role="search"
      aria-label="Buscar paciente"
      onSubmit={(event) => {
        event.preventDefault();
        const query = term.trim();
        router.push(
          query
            ? "/cadastros?busca=" + encodeURIComponent(query)
            : "/cadastros",
        );
      }}
    >
      <Icon name="buscar" />
      <Input
        type="search"
        aria-label="Buscar paciente, CPF ou telefone"
        placeholder="Buscar paciente, CPF ou telefone"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
    </form>
  );
}

function ClinicContent({
  actor,
  summary,
  children,
}: {
  actor: Actor;
  summary: ReturnType<typeof useResource<Dashboard>>;
  children: ReactNode;
}) {
  if (summary.pending) return <SkeletonPage />;
  if (summary.error)
    return (
      <>
        <Fault error={summary.error} />
        <Button variant="secondary" onClick={summary.reload}>
          Tentar novamente
        </Button>
      </>
    );
  if (!summary.data) return null;
  const { billing } = summary.data;
  return (
    <PanelContext.Provider value={{ actor, summary: summary.data }}>
      {billing.code === "suspended" ? (
        <Alert tone="warning" title="Clínica suspensa.">
          O painel está em modo de leitura e os direitos do titular seguem
          disponíveis.
        </Alert>
      ) : billing.code === "grace" || billing.showNotice ? (
        <Alert tone="warning" title="Aviso de assinatura simulada.">
          Dias em atraso: {billing.daysOverdue}.
        </Alert>
      ) : null}
      {children}
    </PanelContext.Provider>
  );
}

export function PanelLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const [error, setError] = useState<Error>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"refresh" | "logout">();
  const actor = session.data;
  const clinicRole = Boolean(actor && actor.role !== "operator");
  const summary = useResource<Dashboard>(
    clinicRole ? "/dashboard/summary" : null,
  );

  useEffect(() => {
    if (session.unauthorized) router.replace("/login");
  }, [session.unauthorized, router]);

  async function manageSession(action: "refresh" | "logout") {
    setBusy(action);
    try {
      await api(`/auth/${action}`, "POST");
      if (action === "logout") router.replace("/login");
      else {
        setNotice("Sessão renovada.");
        setError(undefined);
      }
    } catch (failure) {
      setError(failure as Error);
      if (failure instanceof ApiError && failure.status === 401)
        router.replace("/login");
    } finally {
      setBusy(undefined);
    }
  }

  if (!actor)
    return (
      <main id="conteudo" className="frame page">
        {session.pending || session.unauthorized ? (
          <SkeletonPage heading />
        ) : (
          <>
            <Fault error={session.error} />
            <Button variant="secondary" onClick={session.reload}>
              Tentar novamente
            </Button>
          </>
        )}
      </main>
    );

  const area = panelArea(pathname, actor.role);
  const current = `/${area}`;
  const navigation = panelNavigation(actor.role).map((link) => ({
    ...link,
    icon: icons[link.href.slice(1) as Area],
  }));
  const allowed = navigation.some(({ href }) => href === current);
  const role = roleLabels[actor.role];
  const clinic = summary.data?.clinic;
  const zone = summary.data?.timeZone;
  const description =
    area === "painel" && zone ? today(zone) : descriptions[area];
  return (
    <AppShell
      links={navigation}
      current={current}
      clinic={clinicRole ? clinic : "Operação da plataforma"}
      search={clinicRole ? <PatientSearch /> : undefined}
      tools={
        <>
          <ThemeToggle />
          {clinicRole ? (
            <Link
              className="btn btn-ghost btn-icon"
              href="/painel#notificacoes"
              aria-label="Notificações"
              title="Notificações"
            >
              <Icon name="notificacoes" />
            </Link>
          ) : null}
          <span title={role}>
            <Avatar name={role.split(" ")[0]} />
          </span>
        </>
      }
      account={
        <div className="app-shell-account">
          <div className="app-shell-user">
            <Avatar name={role.split(" ")[0]} />
            <span>
              <strong>{role}</strong>
              <small>{clinic ?? "Modo Clínica"}</small>
            </span>
          </div>
          <div className="app-shell-session">
            <Button
              variant="ghost"
              size="sm"
              disabled={!!busy}
              loading={busy === "refresh"}
              onClick={() => void manageSession("refresh")}
            >
              <Icon name="renovar" />
              Renovar sessão
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!busy}
              loading={busy === "logout"}
              onClick={() => void manageSession("logout")}
            >
              <Icon name="sair" />
              Sair
            </Button>
          </div>
        </div>
      }
    >
      <PageHeader
        title={areas[area]}
        description={allowed ? description : undefined}
        actions={
          area === "painel" && allowed && actor.role !== "dentist" ? (
            <Link className="btn btn-primary" href="/agenda#nova-consulta">
              <Icon name="mais" />
              Nova consulta
            </Link>
          ) : undefined
        }
      />
      <Fault error={error} />
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!allowed ? (
        <Alert tone="danger">Esta área exige outro perfil de acesso.</Alert>
      ) : area === "conta" ? (
        children
      ) : actor.role === "operator" ? (
        pathname === "/painel" ? (
          <Operations />
        ) : (
          children
        )
      ) : (
        <ClinicContent actor={actor} summary={summary}>
          {children}
        </ClinicContent>
      )}
    </AppShell>
  );
}
