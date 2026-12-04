"use client";

import type { ReactNode } from "react";

export function Items<T>({
  items,
  empty = "Nenhum registro.",
  children,
}: {
  items: T[] | undefined;
  empty?: string;
  children: (items: T[]) => ReactNode;
}) {
  if (!items) return null;
  return items.length ? children(items) : <p className="muted">{empty}</p>;
}
