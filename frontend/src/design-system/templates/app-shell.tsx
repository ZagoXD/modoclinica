"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BrandMark, Icon, IconButton, type IconName } from "../atoms";
import { Dialog } from "../organisms";

export type ShellLink = { href: string; label: string; icon?: IconName };

/**
 * Moldura do painel: barra lateral ameixa noturna com a assinatura e as áreas,
 * barra superior com a clínica, a busca e as ferramentas, e o menu em gaveta
 * no celular.
 */
export function AppShell({
  links,
  current,
  clinic,
  search,
  tools,
  account,
  children,
}: {
  links: ReadonlyArray<ShellLink>;
  current: string;
  /** Nome da clínica na barra superior. */
  clinic?: ReactNode;
  /** Busca rápida, visível a partir do tablet. */
  search?: ReactNode;
  /** Ações da barra superior, como notificações e o avatar. */
  tools?: ReactNode;
  /** Perfil e sessão, no rodapé da barra lateral e da gaveta. */
  account: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const navigation = (
    <nav aria-label="Painel" className="app-shell-links">
      {links.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          onClick={close}
        >
          {icon ? <Icon name={icon} /> : null}
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
  return (
    <div className="app-shell">
      <aside className="app-shell-sidebar">
        <Link className="app-shell-brand" href="/painel">
          <BrandMark />
        </Link>
        {navigation}
        <div className="app-shell-foot">{account}</div>
      </aside>
      <div className="app-shell-content">
        <header className="app-shell-bar">
          <div className="app-shell-toggle">
            <IconButton
              label="Menu do painel"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" />
            </IconButton>
          </div>
          {clinic ? <span className="app-shell-clinic">{clinic}</span> : null}
          {search ? <div className="app-shell-search">{search}</div> : null}
          <div className="app-shell-tools">{tools}</div>
        </header>
        <main id="conteudo" className="app-shell-main">
          {children}
        </main>
      </div>
      <Dialog
        open={open}
        onClose={close}
        title="Menu do painel"
        className="app-shell-drawer"
      >
        {navigation}
        <div className="app-shell-foot">{account}</div>
      </Dialog>
    </div>
  );
}
