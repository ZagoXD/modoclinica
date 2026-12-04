"use client";

import Link from "next/link";
import type { ReactNode } from "react";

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
