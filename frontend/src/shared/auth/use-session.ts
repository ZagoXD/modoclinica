"use client";

import { type Actor, ApiError, useResource } from "@/shared/api";

export function useSession() {
  const session = useResource<Actor>("/auth/me");
  return {
    ...session,
    unauthorized:
      session.error instanceof ApiError && session.error.status === 401,
  };
}
