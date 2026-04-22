import { ReactNode } from "react";

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,24,23,0.42)] p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <section className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[32px] border border-white/40 bg-[var(--panel-strong)] p-6 shadow-[0_28px_80px_rgba(17,24,39,0.24)]">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-serif)] text-3xl leading-tight text-[var(--foreground)]">{title}</h2>
            {description ? <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] bg-white/85 text-lg text-[var(--foreground)] transition hover:bg-white"
            aria-label="Fechar modal"
          >
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
