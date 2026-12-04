import type { ApiSchema, Role } from "@/shared/api";

export type User = Omit<ApiSchema<"UserItem">, "role"> & { role: Role };

export function accessStatus(user: User) {
  if (user.pendingInvite) return "pending";
  return user.active ? "active" : "inactive";
}
