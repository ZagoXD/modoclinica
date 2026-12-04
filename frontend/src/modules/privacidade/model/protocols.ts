import type { ApiSchema } from "@/shared/api";

export type Protocol = ApiSchema<"PrivacyRequest">;
export const requestKinds = {
  access: "Acesso aos dados",
  correction: "Correção",
  retention: "Retenção ou descarte",
} as const;

export const requestStates: Record<string, string> = {
  open: "Aberto",
  verified: "Identidade verificada",
  resolved: "Encerrado",
};

export function canExport(protocol: Protocol) {
  return protocol.status === "verified" && protocol.kind === "access";
}
