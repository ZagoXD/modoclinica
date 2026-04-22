import { AppData, Appointment } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Select } from "@/components/atoms/select";
import { Textarea } from "@/components/atoms/textarea";
import { ShellCard } from "@/components/molecules/shell-card";
import { AppointmentsTable } from "@/components/organisms/appointments-table";

export function AgendaPanel({
  data,
  appointmentForm,
  setAppointmentForm,
  availability,
  onFetchAvailability,
  onCreateAppointment,
  activeAppointments,
  onConfirm,
  onStatus,
  onCancel,
  onReschedule,
}: {
  data: AppData;
  appointmentForm: {
    unit: string;
    professional: string;
    patient: string;
    procedure: string;
    date: string;
    time: string;
    notes: string;
  };
  setAppointmentForm: React.Dispatch<
    React.SetStateAction<{
      unit: string;
      professional: string;
      patient: string;
      procedure: string;
      date: string;
      time: string;
      notes: string;
    }>
  >;
  availability: { start: string; end: string; label: string }[];
  onFetchAvailability: () => void;
  onCreateAppointment: () => void;
  activeAppointments: Appointment[];
  onConfirm: (appointment: Appointment) => void;
  onStatus: (appointment: Appointment, status: string) => void;
  onCancel: (appointment: Appointment) => void;
  onReschedule: (appointment: Appointment) => void;
}) {
  return (
    <div className="space-y-6">
      <ShellCard title="Novo agendamento" subtitle="Busque disponibilidade real antes de criar a consulta.">
        <form className="grid gap-4 lg:grid-cols-3">
          <Label>
            Unidade
            <Select value={appointmentForm.unit} onChange={(event) => setAppointmentForm((current) => ({ ...current, unit: event.target.value }))}>
              <option value="">Selecione</option>
              {data.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Profissional
            <Select
              value={appointmentForm.professional}
              onChange={(event) => setAppointmentForm((current) => ({ ...current, professional: event.target.value }))}
            >
              <option value="">Selecione</option>
              {data.professionals.map((professional) => (
                <option key={professional.id} value={professional.id}>
                  {professional.first_name} {professional.last_name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Paciente
            <Select value={appointmentForm.patient} onChange={(event) => setAppointmentForm((current) => ({ ...current, patient: event.target.value }))}>
              <option value="">Selecione</option>
              {data.patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.full_name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Procedimento
            <Select
              value={appointmentForm.procedure}
              onChange={(event) => setAppointmentForm((current) => ({ ...current, procedure: event.target.value }))}
            >
              <option value="">Selecione</option>
              {data.procedures.map((procedure) => (
                <option key={procedure.id} value={procedure.id}>
                  {procedure.name}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            Data
            <Input type="date" value={appointmentForm.date} onChange={(event) => setAppointmentForm((current) => ({ ...current, date: event.target.value }))} />
          </Label>
          <Label>
            Hora
            <Input type="time" value={appointmentForm.time} onChange={(event) => setAppointmentForm((current) => ({ ...current, time: event.target.value }))} />
          </Label>
        </form>
        <div className="mt-4 flex flex-wrap gap-3">
          <ActionButton variant="secondary" onClick={onFetchAvailability}>
            Ver horarios disponiveis
          </ActionButton>
          <ActionButton onClick={onCreateAppointment}>Criar agendamento</ActionButton>
        </div>
        <div className="mt-6">
          <Label>
            Observacoes
            <Textarea
              value={appointmentForm.notes}
              onChange={(event) => setAppointmentForm((current) => ({ ...current, notes: event.target.value }))}
              placeholder="Observacoes da consulta"
            />
          </Label>
        </div>
        {availability.length ? (
          <section className="mt-6 rounded-[24px] border border-[var(--line)] bg-white/75 p-4" aria-labelledby="availability-title">
            <h3 id="availability-title" className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
              Horarios disponiveis
            </h3>
            <div className="flex flex-wrap gap-2">
              {availability.map((slot) => (
                <button
                  key={slot.start}
                  type="button"
                  onClick={() =>
                    setAppointmentForm((current) => ({
                      ...current,
                      date: slot.start.slice(0, 10),
                      time: slot.start.slice(11, 16),
                    }))
                  }
                  className="rounded-full bg-[var(--accent-soft)] px-4 py-2 text-sm font-semibold text-[var(--accent)] transition hover:opacity-85"
                >
                  {slot.label}
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </ShellCard>

      <ShellCard title="Agenda operacional" subtitle="Acompanhe os agendamentos do dia e aja rapidamente nos status.">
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
