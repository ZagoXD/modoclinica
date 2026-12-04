import type { Contact, Entity } from "@/shared/api";

export type Settings = Entity &
  Contact & {
    description?: string;
    bookingInstructions?: string;
    cancellationPolicy?: string;
    timeZone: string;
    slotMinutes: number;
    bufferBefore: number;
    bufferAfter: number;
  };
