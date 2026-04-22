import { ActionButton } from "@/components/atoms/action-button";

export function DashboardHeader({
  error,
  success,
  refreshToken,
  onRefresh,
  onLogout,
}: {
  error: string;
  success: string;
  refreshToken: string;
  onRefresh: () => void;
  onLogout: () => void;
}) {
  return (
    <header className="rounded-[32px] border border-white/50 bg-[rgba(255,252,247,0.9)] p-6 shadow-[var(--shadow)] backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Gestão clínica</p>
          <h2 className="mt-3 font-[var(--font-serif)] text-4xl text-[var(--foreground)]">
            Operação diária da clínica em um fluxo claro, rápido e confiável.
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--muted)]">
            Acompanhe agenda, pacientes, equipe clínica, catálogo de atendimento e configurações institucionais em uma
            única interface.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <ActionButton variant="secondary" onClick={onRefresh}>
            Atualizar dados
          </ActionButton>
          <ActionButton variant="ghost" onClick={onLogout}>
            Encerrar sessão
          </ActionButton>
        </div>
      </div>

      {error ? <p className="mt-4 rounded-2xl bg-rose-100 px-4 py-3 text-sm text-rose-800">{error}</p> : null}
      {success ? <p className="mt-4 rounded-2xl bg-emerald-100 px-4 py-3 text-sm text-emerald-800">{success}</p> : null}
      {refreshToken ? <p className="mt-3 text-xs text-[var(--muted)]">Sessão autenticada e pronta para uso.</p> : null}
    </header>
  );
}
