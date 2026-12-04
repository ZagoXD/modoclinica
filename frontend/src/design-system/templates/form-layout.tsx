import type { FormEvent, ReactNode } from "react";
import { cx } from "@/shared/lib";

/**
 * Formulário nomeado com grade de campos, conteúdo extra, ações e retorno.
 * `disabled` bloqueia todos os controles de uma vez pelo fieldset.
 */
export function FormLayout({
  label,
  onSubmit,
  busy = false,
  disabled = false,
  className,
  children,
  extra,
  actions,
  feedback,
}: {
  label?: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
  extra?: ReactNode;
  actions?: ReactNode;
  feedback?: ReactNode;
}) {
  return (
    <form
      className={cx("form-layout", className)}
      aria-label={label}
      aria-busy={busy}
      onSubmit={onSubmit}
    >
      <fieldset disabled={disabled}>
        <div className="form-grid">{children}</div>
        {extra}
        {actions ? <div className="form-actions">{actions}</div> : null}
      </fieldset>
      {feedback}
    </form>
  );
}
