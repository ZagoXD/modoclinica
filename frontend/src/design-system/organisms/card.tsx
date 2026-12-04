"use client";

import type { ReactNode } from "react";
import { Section } from "./section";

export function Card({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section
      className="card"
      title={title}
      description={description}
      actions={actions}
    >
      {children}
    </Section>
  );
}
