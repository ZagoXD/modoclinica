import type { Role } from "@/shared/api";

export const areas = {
  painel: "Visão geral",
  agenda: "Agenda",
  cadastros: "Pacientes",
  equipe: "Equipe",
  catalogo: "Catálogo",
  configuracoes: "Configurações",
  acessos: "Acessos",
  governanca: "Privacidade",
  operacao: "Operação",
  conta: "Minha conta",
} as const;

export type Area = keyof typeof areas;

const overview: Area[] = ["painel", "agenda", "cadastros"];
const team: Area[] = ["equipe", "catalogo", "configuracoes"];
const allowed: Record<Role, readonly Area[]> = {
  admin: [...overview, ...team, "acessos", "governanca"],
  reception: [...overview, ...team],
  dentist: overview,
  operator: ["operacao"],
};

export function panelNavigation(role: Role) {
  const navigation: readonly Area[] = [...allowed[role], "conta"];
  return navigation.map((area) => ({
    href: `/${area}`,
    label: areas[area],
  }));
}

export function panelArea(pathname: string, role: Role): Area {
  const slug = pathname === "/acessos/cartao" ? "acessos" : pathname.slice(1);
  const area = Object.hasOwn(areas, slug) ? (slug as Area) : "painel";
  return role === "operator" && area === "painel" ? "operacao" : area;
}
