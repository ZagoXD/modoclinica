"use client";

import { type ReactNode, useId } from "react";
import { cx } from "@/shared/lib";
import { Icon } from "../atoms";

export type FieldControl = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  required?: boolean;
};

/**
 * Rótulo, ajuda e erro ligados ao controle. O controle recebe `id`,
 * `aria-describedby`, `aria-invalid` e `required` pela função filha.
 */
export function Field({
  label,
  hint,
  error,
  required,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  optional?: boolean;
  className?: string;
  children: (control: FieldControl) => ReactNode;
}) {
  const id = useId();
  const hintId = id + "-ajuda";
  const errorId = id + "-erro";
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className={cx("field", className)}>
      <label className="lbl" htmlFor={id}>
        {label}
        {required ? <span className="req" aria-hidden="true" /> : null}
        {optional ? <span className="lbl-opt">(opcional)</span> : null}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        required,
      })}
      {hint ? (
        <p id={hintId} className="hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="err">
          <Icon name="erro" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
