"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button, Icon, IconButton } from "../atoms";

const focusable =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const fields =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

/**
 * Diálogo modal nativo e controlado: `open` decide se ele aparece. Abre com
 * `showModal`, prende o foco, trava a rolagem da página, pede o fechamento por
 * `onClose` (Esc, botão Fechar, clique fora ou pedido do sistema) e devolve o
 * foco a quem o abriu. Com `guard`, alterações não salvas pedem confirmação
 * antes de fechar.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  guard = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Variação visual, como a gaveta lateral do menu. */
  className?: string;
  /** Pergunta antes de descartar o que foi preenchido. */
  guard?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const dirty = useRef(false);
  const pressedOutside = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const heading = useId();
  const text = useId();
  const confirmHeading = useId();
  const confirmText = useId();

  useEffect(() => {
    // O <dialog> é sempre renderizado, então a referência existe depois da montagem.
    const dialog = ref.current as HTMLDialogElement;
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dirty.current = false;
      dialog.showModal();
      // O foco vai para o primeiro campo, e não para o botão Fechar.
      dialog.querySelector<HTMLElement>(".modal-body " + fields)?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const confirm = confirmRef.current;
    if (!confirm) return;
    if (confirming && !confirm.open) confirm.showModal();
    else if (!confirming && confirm.open) confirm.close();
  }, [confirming]);

  function requestClose() {
    if (guard && dirty.current) setConfirming(true);
    else onClose();
  }

  // Também roda quando o diálogo fecha sozinho, como no envio de um <form method="dialog">.
  function closed() {
    setConfirming(false);
    opener.current?.focus();
    opener.current = null;
    if (open) onClose();
  }

  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    if (confirming) return;
    if (event.key === "Escape") {
      event.preventDefault();
      requestClose();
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

  // O fundo escurecido pertence ao próprio <dialog>: um clique que começa e
  // termina nele, fora do conteúdo, é um pedido para fechar.
  function outside(event: MouseEvent<HTMLDialogElement>) {
    return event.target === event.currentTarget;
  }

  return (
    <dialog
      ref={ref}
      className={className ? "modal " + className : "modal"}
      aria-labelledby={heading}
      aria-describedby={description ? text : undefined}
      onClose={(event) => {
        // O React repassa ao diálogo externo o fechamento da pergunta interna,
        // que não pode encerrar o formulário.
        if (event.target !== event.currentTarget) return;
        // O evento close chega numa tarefa depois do fechamento: se o diálogo já
        // foi reaberto, o aviso é antigo e não pode fechar a nova abertura.
        if (event.currentTarget.open) return;
        closed();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!confirming) requestClose();
      }}
      onKeyDown={keys}
      onInput={(event) => {
        if (!confirmRef.current?.contains(event.target as Node))
          dirty.current = true;
      }}
      onMouseDown={(event) => {
        pressedOutside.current = outside(event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && outside(event)) requestClose();
        pressedOutside.current = false;
      }}
    >
      <div className="modal-in">
        <div className="modal-head">
          <h2 id={heading}>{title}</h2>
          <IconButton label="Fechar" onClick={requestClose}>
            <Icon name="fechar" />
          </IconButton>
        </div>
        {description ? (
          <p id={text} className="modal-text">
            {description}
          </p>
        ) : null}
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
      {guard ? (
        <dialog
          ref={confirmRef}
          className="modal modal-confirm"
          role="alertdialog"
          aria-labelledby={confirmHeading}
          aria-describedby={confirmText}
          onCancel={(event) => {
            event.preventDefault();
            setConfirming(false);
          }}
          onClose={() => setConfirming(false)}
        >
          <div className="modal-in">
            <span className="modal-confirm-mark" aria-hidden="true">
              <Icon name="aviso" />
            </span>
            <h2 id={confirmHeading}>Sair sem salvar?</h2>
            <p id={confirmText} className="modal-text">
              O que você preencheu neste formulário será descartado.
            </p>
            <div className="modal-foot">
              <Button
                variant="secondary"
                autoFocus
                onClick={() => setConfirming(false)}
              >
                Continuar editando
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirming(false);
                  onClose();
                }}
              >
                Sair sem salvar
              </Button>
            </div>
          </div>
        </dialog>
      ) : null}
    </dialog>
  );
}
