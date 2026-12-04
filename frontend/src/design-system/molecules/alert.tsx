import type { ReactNode } from "react";
import { Icon, type IconName } from "../atoms";

export type AlertTone = "info" | "success" | "warning" | "danger";

const icons: Record<AlertTone, IconName> = {
  info: "info",
  success: "sucesso",
  warning: "aviso",
  danger: "erro",
};

/**
 * Mensagem de estado. Erro é anunciado como `alert`; os demais tons, como
 * `status`. Use `live={false}` para conteúdo que já estava na página.
 */
export function Alert({
  tone = "info",
  title,
  children,
  actions,
  live = true,
}: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  live?: boolean;
}) {
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={"alert alert-" + tone}
    >
      <Icon name={icons[tone]} />
      <div className="alert-body">
        {title ? <strong>{title}</strong> : null}
        {children ? <p>{children}</p> : null}
      </div>
      {actions ? <div className="alert-actions">{actions}</div> : null}
    </div>
  );
}
