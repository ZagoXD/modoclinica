"use client";

import type { ReactNode } from "react";
import { EmptyState } from "./empty-state";

export function Items<T>({
  items,
  empty = "Nenhum registro.",
  emptyAction,
  children,
}: {
  items: T[] | undefined;
  empty?: string;
  emptyAction?: ReactNode;
  children: (items: T[]) => ReactNode;
}) {
  if (!items) return null;
  return items.length ? (
    children(items)
  ) : (
    <EmptyState title={empty} action={emptyAction} />
  );
}
