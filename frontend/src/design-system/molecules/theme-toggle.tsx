"use client";

import { useSyncExternalStore } from "react";
import { cx } from "@/shared/lib";
import { Icon } from "../atoms";
import { type Theme, themeCookie } from "./theme";

const darkQuery = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "light" || chosen === "dark") return chosen;
  return matchMedia(darkQuery).matches ? "dark" : "light";
}

function subscribe(listener: () => void) {
  const media = matchMedia(darkQuery);
  media.addEventListener("change", listener);
  listeners.add(listener);
  return () => {
    media.removeEventListener("change", listener);
    listeners.delete(listener);
  };
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${themeCookie}=${theme}; path=/; max-age=31536000; samesite=lax`;
  listeners.forEach((listener) => listener());
}

/**
 * Alterna entre os temas claro e escuro. Sem escolha salva, o painel segue o
 * sistema. A troca usa uma transição de página inteira, e nenhuma cor de
 * componente anima, para não escurecer botões durante a mudança.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => null);
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className={cx("btn btn-ghost btn-icon theme-toggle", className)}
      aria-label="Tema escuro"
      aria-pressed={theme ? dark : undefined}
      title={dark ? "Usar tema claro" : "Usar tema escuro"}
      onClick={() => {
        const next: Theme = currentTheme() === "dark" ? "light" : "dark";
        const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!calm && document.startViewTransition)
          document.startViewTransition(() => applyTheme(next));
        else applyTheme(next);
      }}
    >
      <Icon name="lua" className="theme-moon" />
      <Icon name="sol" className="theme-sun" />
    </button>
  );
}
