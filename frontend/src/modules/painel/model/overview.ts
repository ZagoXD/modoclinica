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
  billing_grace_0: "A assinatura vence hoje. Consulte o faturamento.",
  billing_grace_3: "A assinatura está em atraso há três dias.",
  billing_grace_7:
    "Último dia de carência. Regularize a assinatura para manter a operação.",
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
