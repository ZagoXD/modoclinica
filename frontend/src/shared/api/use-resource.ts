"use client";

import { useEffect, useState } from "react";
import { api } from "./client";

export function useResource<T>(path: string | null, body?: object) {
  const [revision, setRevision] = useState(0);
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const key = path ? JSON.stringify([path, serialized, revision]) : null;
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>({
    key: "",
  });
  useEffect(() => {
    if (!path || !key) return;
    const request = new AbortController();
    api<T>(
      path,
      serialized ? "POST" : "GET",
      serialized ? JSON.parse(serialized) : undefined,
      request.signal,
    ).then(
      (data) => {
        if (!request.signal.aborted) setState({ key, data });
      },
      (error: Error) => {
        if (!request.signal.aborted) setState({ key, error });
      },
    );
    return () => request.abort();
  }, [key, path, serialized]);
  return {
    data: state.key === key ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    pending: Boolean(key && key !== state.key),
    reload: () => setRevision((value) => value + 1),
  };
}
