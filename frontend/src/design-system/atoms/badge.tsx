import type { ReactNode } from "react";
import { statuses } from "@/shared/lib";

export type BadgeTone =
  | "info"
  | "success"
  | "neutral"
  | "warning"
  | "danger"
  | "draft"
  | "new";

/** Selo com ponto e palavra: a cor nunca é a única pista do estado. */
export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span className={"badge badge-" + tone}>
      <span className="dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export const statusTones: Record<string, BadgeTone> = {
  scheduled: "info",
  confirmed: "success",
  completed: "neutral",
  absent: "warning",
  cancelled: "danger",
  draft: "draft",
  active: "success",
  grace: "warning",
  suspended: "danger",
  inactive: "neutral",
};

/** Selo de um estado da API, com o rótulo em português. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={statusTones[status] ?? "neutral"}>
      {statuses[status] ?? status}
    </Badge>
  );
}
