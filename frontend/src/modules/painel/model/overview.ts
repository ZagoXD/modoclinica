import type { Dashboard } from "@/shared/api";

const labels: Readonly<Record<string, string>> = {
  created: "Consulta agendada",
  edited: "Consulta atualizada",
  confirm: "Consulta confirmada",
  rescheduled: "Consulta remarcada",
  cancel: "Consulta cancelada",
  complete: "Consulta concluída",
  absent: "Falta registrada",
  restore: "Consulta restaurada",
};

export function notificationLabel(kind: string) {
  return labels[kind] ?? kind;
}

export const checklist = [
  { key: "units", label: "Unidades", href: "/configuracoes/unidades" },
  { key: "unitHours", label: "Expediente", href: "/configuracoes/unidades" },
  { key: "dentists", label: "Equipe", href: "/equipe" },
  { key: "procedures", label: "Procedimentos", href: "/catalogo" },
] as const satisfies ReadonlyArray<{
  key: keyof NonNullable<Dashboard["setup"]>;
  label: string;
  href: string;
}>;
