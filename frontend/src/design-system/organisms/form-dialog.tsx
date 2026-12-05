"use client";

import type { ReactNode } from "react";
import { Dialog } from "./dialog";

/**
 * Cadastro em modal: título, botão Fechar e o formulário com a ação de
 * adicionar no rodapé. O conteúdo só existe enquanto o modal está aberto, então
 * cada abertura começa com o formulário limpo. Fechar com dados preenchidos
 * pede confirmação.
 */
export function FormDialog({
  open,
  onClose,
  title,
  description,
  children,
  steps = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Fluxo em etapas, com mais de um formulário: o rodapé não fica fixo. */
  steps?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      className={steps ? "modal-form modal-steps" : "modal-form"}
      guard
    >
      {open ? children : null}
    </Dialog>
  );
}
