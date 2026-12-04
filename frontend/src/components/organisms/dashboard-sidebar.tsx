import Link from "next/link";

import { Notification, Tenant, User } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { DashboardRouteKey } from "@/components/organisms/dashboard-app";

const navigationItems: Array<{
  key: DashboardRouteKey;
  label: string;
  href: string;
}> = [
  { key: "painel", label: "Painel", href: "/painel" },
  { key: "agenda", label: "Agenda", href: "/agenda" },
  { key: "cadastros", label: "Cadastros", href: "/cadastros" },
  { key: "catalogo", label: "Catálogo", href: "/catalogo" },
  { key: "configuracoes", label: "Configurações", href: "/configuracoes" },
];

export function DashboardSidebar({
  currentTenant,
  currentUser,
  notifications,
  activeRoute,
  logout,
}: {
  currentTenant: Tenant;
  currentUser: User;
  notifications: Notification[];
  activeRoute: DashboardRouteKey;
  logout: () => void;
}) {
  return (
    <aside className="sticky top-4 hidden h-[calc(100vh-2rem)] w-80 flex-col rounded-[32px] border border-white/50 bg-[rgba(255,252,247,0.9)] p-6 shadow-[var(--shadow)] backdrop-blur lg:flex">
      <article className="rounded-[24px] bg-[linear-gradient(135deg,#0d8b72,#115b53)] p-5 text-white">
        <p className="text-xs uppercase tracking-[0.18em] text-white/70">
          Modo Clínica
        </p>
        <h1 className="mt-3 font-[var(--font-serif)] text-3xl">
          {currentTenant.name}
        </h1>
        <p className="mt-2 text-sm text-white/80">
          {currentUser.first_name} {currentUser.last_name}
        </p>
        <p className="text-sm text-white/70">{currentUser.email}</p>
      </article>

      <nav className="mt-6" aria-label="Navegação principal do painel">
        <ul className="space-y-2">
          {navigationItems.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className={`block w-full rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${
                  activeRoute === item.key
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--foreground)] hover:bg-white/70"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section
        className="mt-auto rounded-[24px] border border-[var(--line)] bg-white/70 p-4"
        aria-labelledby="sidebar-notifications"
      >
        <h2
          id="sidebar-notifications"
          className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]"
        >
          Notificações
        </h2>
        <div className="mt-3 space-y-3">
          {notifications.slice(0, 3).map((notification) => (
            <article
              key={notification.id}
              className="rounded-2xl bg-[var(--panel-strong)] p-3"
            >
              <h3 className="text-sm font-semibold">{notification.title}</h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {notification.body}
              </p>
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
