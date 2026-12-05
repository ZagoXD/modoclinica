"use client";

import { type ReactNode, useId } from "react";
import { cx } from "@/shared/lib";

/** Seção nomeada pelo próprio título, com descrição e ações opcionais. */
export function Section({
  title,
  description,
  actions,
  level = 2,
  className,
  id,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  level?: 2 | 3;
  className?: string;
  /** Âncora da seção, para links como o do sino de notificações. */
  id?: string;
  children?: ReactNode;
}) {
  const heading = useId();
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section
      id={id}
      className={cx("section", className)}
      aria-labelledby={heading}
    >
      <div className="section-head">
        <div className="section-title">
          <Heading id={heading}>{title}</Heading>
          {description ? <p className="section-text">{description}</p> : null}
        </div>
        {actions ? <div className="section-actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
