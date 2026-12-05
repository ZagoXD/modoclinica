"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "../atoms";
import { ThemeToggle } from "../molecules";
import { AccessStage } from "./access-stage";

/**
 * Telas de acesso: o formulário à esquerda, sempre no tema escolhido, e o
 * palco de marca em ameixa noturna à direita. No celular, o formulário vem
 * primeiro e o palco desce para baixo dele.
 */
export function AccessShell({ children }: { children: ReactNode }) {
  return (
    <div className="access">
      <main id="conteudo" className="access-main">
        <div className="access-top">
          <Link className="brand" href="/">
            <BrandMark />
          </Link>
          <ThemeToggle />
        </div>
        <div className="access-body">{children}</div>
        <p className="access-legal">
          Acesso para as equipes das clínicas do piloto.{" "}
          <Link href="/privacidade">Privacidade</Link> ·{" "}
          <Link href="/termos">Termos do piloto</Link>
        </p>
      </main>
      <AccessStage />
    </div>
  );
}
