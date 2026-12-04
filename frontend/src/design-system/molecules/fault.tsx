"use client";

import { Alert } from "./alert";

export function Fault({ error }: { error?: Error }) {
  return error ? <Alert tone="danger">{error.message}</Alert> : null;
}
