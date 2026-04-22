import { Notification, Tenant, User } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";

type ViewKey = "overview" | "agenda" | "cadastros" | "catalogo" | "config";

const navigationItems: Array<{ key: ViewKey; label: string }> = [
  { key: "overview", label: "Visao geral" },
  { key: "agenda", label: "Agenda" },
  { key: "cadastros", label: "Cadastros" },
  { key: "catalogo", label: "Catalogo" },
  { key: "config", label: "Configuracoes" },
];

export function DashboardSidebar({
  currentTenant,
  currentUser,
  notifications,
  activeView,
  setActiveView,
  logout,
}: {
  currentTenant: Tenant;
  currentUser: User;
  notifications: Notification[];
  activeView: ViewKey;
  setActiveView: (view: ViewKey) => void;
  logout: () => void;
}) {
  return (
    <aside className="sticky top-4 hidden h-[calc(100vh-2rem)] w-80 flex-col rounded-[32px] border border-white/50 bg-[rgba(255,252,247,0.9)] p-6 shadow-[var(--shadow)] backdrop-blur lg:flex">
      <article className="rounded-[24px] bg-[linear-gradient(135deg,#0d8b72,#115b53)] p-5 text-white">
        <p className="text-xs uppercase tracking-[0.18em] text-white/70">Tenant ativo</p>
        <h1 className="mt-3 font-[var(--font-serif)] text-3xl">{currentTenant.name}</h1>
        <p className="mt-2 text-sm text-white/80">
          {currentUser.first_name} {currentUser.last_name}
        </p>
        <p className="text-sm text-white/70">{currentUser.email}</p>
      </article>

      <nav className="mt-6" aria-label="Navegacao principal do painel">
        <ul className="space-y-2">
          {navigationItems.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => setActiveView(item.key)}
                className={`w-full rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${
                  activeView === item.key
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--foreground)] hover:bg-white/70"
                }`}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section className="mt-auto rounded-[24px] border border-[var(--line)] bg-white/70 p-4" aria-labelledby="sidebar-notifications">
        <h2 id="sidebar-notifications" className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Notificacoes
        </h2>
        <div className="mt-3 space-y-3">
          {notifications.slice(0, 3).map((notification) => (
            <article key={notification.id} className="rounded-2xl bg-[var(--panel-strong)] p-3">
              <h3 className="text-sm font-semibold">{notification.title}</h3>
              <p className="mt-1 text-xs text-[var(--muted)]">{notification.body}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="mt-4">
        <ActionButton variant="ghost" onClick={logout}>
          Sair
        </ActionButton>
      </div>
    </aside>
  );
}
