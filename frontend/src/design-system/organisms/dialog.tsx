"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { Icon, IconButton } from "../atoms";

const focusable =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo modal nativo e controlado: `open` decide se ele aparece. Abre com
 * `showModal`, prende o foco, pede o fechamento por `onClose` (Esc, botão
 * Fechar ou pedido do sistema) e devolve o foco a quem o abriu.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Variação visual, como a gaveta lateral do menu. */
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useId();
  const text = useId();

  useEffect(() => {
    // O <dialog> é sempre renderizado, então a referência existe depois da montagem.
    const dialog = ref.current as HTMLDialogElement;
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Também roda quando o diálogo fecha sozinho, como no envio de um <form method="dialog">.
  function closed() {
    opener.current?.focus();
    opener.current = null;
    if (open) onClose();
  }

  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(focusable),
    ];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      className={className ? "modal " + className : "modal"}
      aria-labelledby={heading}
      aria-describedby={description ? text : undefined}
      onClose={closed}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={keys}
    >
      <div className="modal-in">
        <div className="modal-head">
          <h2 id={heading}>{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <Icon name="fechar" />
          </IconButton>
        </div>
        {description ? (
          <p id={text} className="modal-text">
            {description}
          </p>
        ) : null}
        {children}
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </dialog>
  );
}
