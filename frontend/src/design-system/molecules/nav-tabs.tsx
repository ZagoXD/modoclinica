"use client";

import Link from "next/link";
import { Icon, type IconName } from "../atoms";

export type NavTab = {
  href: string;
  label: string;
  description?: string;
  icon?: IconName;
};

/**
 * Abas que levam a páginas: cada aba é um link, e a da página atual (ou de uma
 * subpágina dela) fica marcada com aria-current.
 */
export function NavTabs({
  label,
  items,
  current,
}: {
  label: string;
  items: NavTab[];
  current: string;
}) {
  return (
    <nav className="nav-tabs" aria-label={label}>
      <ul>
        {items.map(({ href, label: name, description, icon }) => {
          const active = current === href || current.startsWith(href + "/");
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined}>
                {icon ? (
                  <span className="nav-tabs-icon" aria-hidden="true">
                    <Icon name={icon} />
                  </span>
                ) : null}
                <span className="nav-tabs-text">
                  <strong>{name}</strong>
                  {description ? <small>{description}</small> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
