"use client";

import { type ReactNode, useId } from "react";
import { cx } from "@/shared/lib";
import { Alert, EmptyState, SkeletonText } from "../molecules";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "start" | "end";
};

/**
 * Tabela com cabeçalho fixo e estados de carregamento, erro e vazio. A área
 * rolável é uma região nomeada pela legenda e alcançável pelo teclado.
 */
export function DataTable<T>({
  caption,
  hideCaption = false,
  columns,
  rows,
  rowKey,
  loading = false,
  error,
  empty = "Nenhum registro.",
  emptyAction,
}: {
  caption: string;
  hideCaption?: boolean;
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: Error;
  empty?: string;
  emptyAction?: ReactNode;
}) {
  const id = useId();
  const span = columns.length;
  let body: ReactNode;
  if (error)
    body = (
      <tr>
        <td colSpan={span} className="tbl-state">
          <Alert tone="danger">{error.message}</Alert>
        </td>
      </tr>
    );
  else if (loading)
    body = (
      <tr>
        <td colSpan={span} className="tbl-state">
          <SkeletonText lines={3} />
        </td>
      </tr>
    );
  else if (!rows?.length)
    body = (
      <tr>
        <td colSpan={span} className="tbl-state">
          <EmptyState title={empty} action={emptyAction} />
        </td>
      </tr>
    );
  else
    body = rows.map((row) => (
      <tr key={rowKey(row)}>
        {columns.map((column) => (
          <td key={column.key} className={cx(column.align === "end" && "r")}>
            {column.cell(row)}
          </td>
        ))}
      </tr>
    ));
  return (
    <div className="tbl-wrap" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="tbl" aria-busy={loading || undefined}>
        <caption id={id} className={cx(hideCaption && "sr-only")}>
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cx(column.align === "end" && "r")}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{body}</tbody>
      </table>
    </div>
  );
}
