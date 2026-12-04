import type { ReactNode } from "react";
import { cx } from "@/shared/lib";
import { PageHeader } from "../organisms";

/** Página do painel: cabeçalho, conteúdo e coluna complementar opcional. */
export function PageLayout({
  title,
  description,
  actions,
  aside,
  asideLabel = "Complementar",
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  asideLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="page-layout">
      <PageHeader title={title} description={description} actions={actions} />
      <div className={cx("page-layout-body", Boolean(aside) && "with-aside")}>
        <div className="page-layout-main">{children}</div>
        {aside ? (
          <aside className="page-layout-aside" aria-label={asideLabel}>
            {aside}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
