"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Alert, AppShell, Button, Fault, Wait } from "@/design-system";
import { Operations } from "@/modules/operacao";
import {
  type Actor,
  api,
  ApiError,
  type Dashboard,
  useResource,
} from "@/shared/api";
import {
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

function ClinicContent({
  actor,
  children,
}: {
  actor: Actor;
  children: ReactNode;
}) {
  const summary = useResource<Dashboard>("/dashboard/summary");
  if (summary.pending) return <Wait />;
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
  const { billing, clinic } = summary.data;
  return (
    <PanelContext.Provider value={{ actor, summary: summary.data }}>
      <p className="muted">{clinic}</p>
      {billing.code === "suspended" ? (
        <Alert tone="warning">
          Clínica suspensa. O painel está em modo de leitura e os direitos do
          titular seguem disponíveis.
        </Alert>
      ) : billing.code === "grace" || billing.showNotice ? (
        <Alert tone="warning">
          Aviso de assinatura simulada. Dias em atraso: {billing.daysOverdue}.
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

  const actor = session.data;
  if (!actor)
    return (
      <main id="conteudo" className="frame page">
        {session.pending || session.unauthorized ? (
          <Wait />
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
  const navigation = panelNavigation(actor.role);
  return (
    <AppShell
      links={navigation}
      current={current}
      account={
        <div className="app-shell-account">
          <span>{roleLabels[actor.role]}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={!!busy}
            loading={busy === "refresh"}
            onClick={() => void manageSession("refresh")}
          >
            Renovar sessão
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!!busy}
            loading={busy === "logout"}
            onClick={() => void manageSession("logout")}
          >
            Sair
          </Button>
        </div>
      }
    >
      <h1>{areas[area]}</h1>
      <Fault error={error} />
      {notice ? <p role="status">{notice}</p> : null}
      {!navigation.some(({ href }) => href === current) ? (
        <p role="alert">Esta área exige outro perfil de acesso.</p>
      ) : area === "conta" ? (
        children
      ) : actor.role === "operator" ? (
        pathname === "/painel" ? (
          <Operations />
        ) : (
          children
        )
      ) : (
        <ClinicContent actor={actor}>{children}</ClinicContent>
      )}
    </AppShell>
  );
}
