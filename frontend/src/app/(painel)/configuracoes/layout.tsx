"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { type NavTab, NavTabs } from "@/design-system";
import { useClinicPanel } from "../panel-layout";

const tabs: (NavTab & { admin?: boolean })[] = [
  {
    href: "/configuracoes/clinica",
    label: "Dados da clínica",
    description: "Nome, contato, fuso e regras da agenda",
    icon: "clinica",
  },
  {
    href: "/configuracoes/unidades",
    label: "Unidades",
    description: "Funcionamento, quem atende e exceções",
    icon: "local",
  },
  {
    href: "/configuracoes/whatsapp",
    label: "Telefone e WhatsApp",
    description: "Linha da clínica e envio de mensagens",
    icon: "telefone",
    admin: true,
  },
  {
    href: "/configuracoes/site",
    label: "Site da clínica",
    description: "Página pública e domínio",
    icon: "site",
    admin: true,
  },
];

export default function Layout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { actor } = useClinicPanel();
  const items = tabs
    .filter(({ admin }) => !admin || actor.role === "admin")
    .map(({ href, label, description, icon }) => ({
      href,
      label,
      description,
      icon,
    }));
  return (
    <>
      <NavTabs label="Configurações" items={items} current={pathname} />
      {children}
    </>
  );
}
