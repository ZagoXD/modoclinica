import { AppData, Appointment } from "@/lib/api";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { MetricCard } from "@/components/molecules/metric-card";
import { ShellCard } from "@/components/molecules/shell-card";
import { AppointmentsTable } from "@/components/organisms/appointments-table";

export function OverviewPanel({
  data,
  appointmentDayFilter,
  setAppointmentDayFilter,
  activeAppointments,
  onConfirm,
  onStatus,
  onCancel,
  onReschedule,
}: {
  data: AppData;
  appointmentDayFilter: string;
  setAppointmentDayFilter: (value: string) => void;
  activeAppointments: Appointment[];
  onConfirm: (appointment: Appointment) => void;
  onStatus: (appointment: Appointment, status: string) => void;
  onCancel: (appointment: Appointment) => void;
  onReschedule: (appointment: Appointment) => void;
}) {
  return (
    <div className="space-y-6">
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores da clínica">
        <MetricCard label="Pacientes" value={data.summary.metrics.patients} tone="text-[var(--foreground)]" />
        <MetricCard label="Profissionais" value={data.summary.metrics.professionals} tone="text-[var(--accent)]" />
        <MetricCard label="Procedimentos" value={data.summary.metrics.procedures} tone="text-[var(--warning)]" />
        <MetricCard
          label="Agendamentos hoje"
          value={data.summary.metrics.appointments_today}
          tone="text-[var(--foreground)]"
        />
      </section>

      <ShellCard
        title="Agenda de hoje"
        subtitle="Resumo dos principais atendimentos do dia para a recepção agir rapidamente."
        aside={
          <Label>
            Dia
            <Input type="date" value={appointmentDayFilter} onChange={(event) => setAppointmentDayFilter(event.target.value)} />
          </Label>
        }
      >
        <AppointmentsTable
          appointments={activeAppointments}
          onConfirm={onConfirm}
          onStatus={onStatus}
          onCancel={onCancel}
          onReschedule={onReschedule}
        />
      </ShellCard>
    </div>
  );
}
