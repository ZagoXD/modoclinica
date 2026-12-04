import type { Hours } from "@/shared/forms";

export type Calendar = {
  weekly: (Hours & { weekday: number })[];
  exceptions: (Hours & { day: string })[];
};
