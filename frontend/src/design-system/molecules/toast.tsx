"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../atoms";

/**
 * Aviso passageiro de conclusão, no canto da tela. Entra, fica alguns
 * segundos e sai sozinho; `onDone` avisa quando a saída termina. Use uma
 * `key` nova para mostrar outro aviso.
 */
export function Toast({
  children,
  onDone,
}: {
  children: ReactNode;
  onDone?: () => void;
}) {
  // No <body>, para que painéis animados com transform não prendam a posição fixa.
  return createPortal(
    <div
      className="toast"
      role="status"
      onAnimationEnd={(event) => {
        if (event.animationName === "toast-out") onDone?.();
      }}
    >
      <Icon name="check" />
      {children}
    </div>,
    document.body,
  );
}
