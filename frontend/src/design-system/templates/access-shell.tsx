"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark, Icon } from "../atoms";

/** Telas de acesso: painel de marca em ameixa noturna e o formulário ao lado. */
export function AccessShell({ children }: { children: ReactNode }) {
  return (
    <div className="access">
      <aside className="access-brand">
        <Link className="brand" href="/">
          <BrandMark />
        </Link>
        <div className="access-pitch">
          <p>
            Agenda e operação para clínicas odontológicas. Uma tela clara para
            quem recebe, atende e administra.
          </p>
          <ul>
            <li>
              <Icon name="agenda" />
              Agenda por dentista, unidade e situação
            </li>
            <li>
              <Icon name="pacientes" />
              Pacientes, contatos e histórico num só lugar
            </li>
            <li>
              <Icon name="escudo" />
              Perfis de acesso e direitos do titular
            </li>
          </ul>
        </div>
        <small>
          <Link href="/privacidade">Privacidade</Link> ·{" "}
          <Link href="/termos">Termos do piloto</Link>
        </small>
      </aside>
      <main id="conteudo" className="access-main">
        {children}
      </main>
    </div>
  );
}
