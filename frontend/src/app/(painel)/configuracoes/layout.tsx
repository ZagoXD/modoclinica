"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { type NavTab, NavTabs } from "@/design-system";

const tabs: NavTab[] = [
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
];

export default function Layout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <NavTabs label="Configurações" items={tabs} current={pathname} />
      {children}
    </>
  );
}
