"use client";

import { api, type ApiSchema, useResource } from "@/shared/api";

export type Notification = ApiSchema<"Notification">;

export function useNotifications() {
  const resource = useResource<Notification[]>("/notifications");
  return {
    ...resource,
    async markRead(id: Notification["id"]) {
      await api(`/notifications/${id}/read`, "PUT");
      resource.reload();
    },
  };
}
