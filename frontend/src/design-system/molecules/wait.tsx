"use client";

import type { ReactNode } from "react";
import { Spinner } from "../atoms";

export function Wait({ children = "Carregando…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="wait">
      <Spinner />
      {children}
    </p>
  );
}
