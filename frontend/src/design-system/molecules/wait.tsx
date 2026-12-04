"use client";

import type { ReactNode } from "react";

export function Wait({ children = "Carregando…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="loading">
      <span aria-hidden="true" />
      {children}
    </p>
  );
}
