import type { Entity } from "@/shared/api";

export type Patient = Entity & {
  dentistId: string;
  ageGroup: string;
  cpfMasked?: string;
  planId?: string;
  phone?: string;
  email?: string;
  whatsApp: boolean;
};
