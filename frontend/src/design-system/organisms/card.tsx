"use client";

import type { ReactNode } from "react";
import { Section } from "./section";

export function Card({
  title,
  description,
  actions,
  id,
  children,
}: {
  title: string;
  id?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section
      className="card"
      id={id}
      title={title}
      description={description}
      actions={actions}
    >
      {children}
    </Section>
  );
}
