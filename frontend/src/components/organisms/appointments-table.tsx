import { Appointment } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import { ActionButton } from "@/components/atoms/action-button";
import { StatusPill } from "@/components/atoms/status-pill";

export function AppointmentsTable({
  appointments,
  onConfirm,
  onStatus,
  onCancel,
  onReschedule,
}: {
  appointments: Appointment[];
  onConfirm: (appointment: Appointment) => void;
  onStatus: (appointment: Appointment, status: string) => void;
  onCancel: (appointment: Appointment) => void;
  onReschedule: (appointment: Appointment) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[24px] border border-[var(--line)] bg-white/70">
      <table className="w-full border-collapse">
        <thead className="border-b border-[var(--line)] bg-white/55">
          <tr className="text-left text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
            <th className="px-5 py-3">Paciente</th>
            <th className="px-5 py-3">Profissional</th>
            <th className="px-5 py-3">Horário</th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3">Ações</th>
          </tr>
        </thead>
        <tbody>
          {appointments.map((appointment) => (
            <tr key={appointment.id} className="border-b border-[var(--line)] align-top text-sm text-[var(--foreground)] last:border-b-0">
              <td className="px-5 py-4">
                <div className="font-semibold">{appointment.patient_name}</div>
                <div className="text-xs text-[var(--muted)]">{appointment.procedure_name}</div>
              </td>
              <td className="px-5 py-4">{appointment.professional_name}</td>
              <td className="px-5 py-4">{formatDateTime(appointment.scheduled_start)}</td>
              <td className="px-5 py-4">
                <StatusPill status={appointment.status} label={appointment.status_label} />
              </td>
              <td className="px-5 py-4">
                <div className="flex flex-wrap gap-2">
                  {appointment.status === "scheduled" ? (
                    <ActionButton variant="secondary" onClick={() => onConfirm(appointment)}>
                      Confirmar
                    </ActionButton>
                  ) : null}
                  <ActionButton variant="ghost" onClick={() => onReschedule(appointment)}>
                    Remarcar
                  </ActionButton>
                  <ActionButton variant="ghost" onClick={() => onStatus(appointment, "completed")}>
                    Concluir
                  </ActionButton>
                  <ActionButton variant="ghost" onClick={() => onStatus(appointment, "no_show")}>
                    Falta
                  </ActionButton>
                  {appointment.status !== "canceled" ? (
                    <ActionButton variant="ghost" onClick={() => onCancel(appointment)}>
                      Cancelar
                    </ActionButton>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
