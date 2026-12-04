"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "../atoms";
import { Dialog } from "../organisms";

export function AppShell({
  links,
  current,
  account,
  children,
}: {
  links: ReadonlyArray<{ href: string; label: string }>;
  current: string;
  account: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const navigation = (
    <nav aria-label="Painel" className="app-shell-links">
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          onClick={close}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
  return (
    <div className="app-shell">
      <aside className="app-shell-sidebar">
        <Link className="app-shell-brand" href="/painel">
          Modo Clínica
        </Link>
        {navigation}
      </aside>
      <div className="app-shell-content">
        <header className="app-shell-bar">
          <div className="app-shell-toggle">
            <Button
              variant="secondary"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              Menu do painel
            </Button>
          </div>
          {account}
        </header>
        <main id="conteudo" className="app-shell-main">
          {children}
        </main>
      </div>
      <Dialog open={open} onClose={close} title="Menu do painel">
        <div className="app-shell-drawer">{navigation}</div>
      </Dialog>
    </div>
  );
}
