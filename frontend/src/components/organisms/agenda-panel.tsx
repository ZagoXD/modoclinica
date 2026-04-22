"use client";

import { Eye, Pencil } from "lucide-react";
import { useMemo, useState } from "react";

import { AppData, Appointment } from "@/lib/api";
import { APPOINTMENT_HISTORY_DAYS, getAppointmentStatusLabel, getSourceLabel } from "@/lib/presentation";
import { formatDateTime, formatTime, toDateInputValue, toIso } from "@/lib/utils";
import { ActionButton } from "@/components/atoms/action-button";
import { IconButton } from "@/components/atoms/icon-button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Modal } from "@/components/atoms/modal";
import { Select } from "@/components/atoms/select";
import { Textarea } from "@/components/atoms/textarea";
import { ShellCard } from "@/components/molecules/shell-card";
import { StatusPill } from "@/components/atoms/status-pill";
import { AppointmentCalendar } from "@/components/organisms/appointment-calendar";

type AppointmentDraft = {
  unit: string;
  professional: string;
  patient: string;
  procedure: string;
  date: string;
  time: string;
  notes: string;
};

type AgendaModalMode = "create" | "view" | "edit";

function getWeekdayIndex(value: Date) {
  return (value.getDay() + 6) % 7;
}

export function AgendaPanel({
  data,
  appointments,
  loadingAppointments,
  onLoadAppointments,
  onFetchAvailability,
  onCreateAppointment,
  onUpdateAppointment,
  onDeleteAppointment,
  onConfirm,
  onStatus,
  onCancel,
}: {
  data: AppData;
  appointments: Appointment[];
  loadingAppointments: boolean;
  onLoadAppointments: (start: string, end: string) => Promise<void>;
  onFetchAvailability: (payload: { professional: number; unit: number; procedure: number; date: string }) => Promise<
    { start: string; end: string; label: string }[]
  >;
  onCreateAppointment: (payload: {
    unit: number;
    professional: number;
    patient: number;
    procedure: number;
    scheduled_start: string;
    notes: string;
    source: string;
  }) => Promise<void>;
  onUpdateAppointment: (
    appointmentId: number,
    payload: {
      unit: number;
      professional: number;
      patient: number;
      procedure: number;
      scheduled_start: string;
      notes: string;
      source: string;
    },
  ) => Promise<void>;
  onDeleteAppointment: (appointment: Appointment) => Promise<void>;
  onConfirm: (appointment: Appointment) => Promise<void>;
  onStatus: (appointment: Appointment, status: string) => Promise<void>;
  onCancel: (appointment: Appointment) => Promise<void>;
}) {
  const defaultUnit = data.me.unit ? String(data.me.unit) : data.units[0] ? String(data.units[0].id) : "";
  const [calendarView, setCalendarView] = useState<"dayGridMonth" | "timeGridWeek">("timeGridWeek");
  const [calendarTitle, setCalendarTitle] = useState("Agenda");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<AgendaModalMode>("create");
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<number | null>(null);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [availability, setAvailability] = useState<{ start: string; end: string; label: string }[]>([]);
  const [draft, setDraft] = useState<AppointmentDraft>({
    unit: defaultUnit,
    professional: "",
    patient: "",
    procedure: "",
    date: toDateInputValue(new Date()),
    time: "09:00",
    notes: "",
  });

  const selectedAppointment = useMemo(
    () => appointments.find((appointment) => appointment.id === selectedAppointmentId) ?? null,
    [appointments, selectedAppointmentId],
  );

  const slotBounds = useMemo(() => {
    const openings = [...data.unitHours.map((hour) => hour.open_time), ...data.schedules.map((schedule) => schedule.start_time)];
    const closings = [...data.unitHours.map((hour) => hour.close_time), ...data.schedules.map((schedule) => schedule.end_time)];
    return {
      slotMinTime: openings.sort()[0] ?? "07:00:00",
      slotMaxTime: closings.sort().reverse()[0] ?? "20:00:00",
    };
  }, [data.schedules, data.unitHours]);

  function getSuggestedTime(date: Date, unitId: string, professionalId: string) {
    const weekday = getWeekdayIndex(date);
    const matchingSchedule =
      professionalId && unitId
        ? data.schedules.find(
            (schedule) =>
              schedule.weekday === weekday &&
              schedule.unit === Number(unitId) &&
              schedule.professional === Number(professionalId),
          )
        : undefined;

    if (matchingSchedule) {
      return matchingSchedule.start_time.slice(0, 5);
    }

    const matchingUnitHour = unitId
      ? data.unitHours.find((hour) => hour.weekday === weekday && hour.unit === Number(unitId) && !hour.is_closed)
      : undefined;

    return matchingUnitHour?.open_time.slice(0, 5) ?? "09:00";
  }

  function buildDraftFromAppointment(appointment: Appointment): AppointmentDraft {
    return {
      unit: String(appointment.unit),
      professional: String(appointment.professional),
      patient: String(appointment.patient),
      procedure: String(appointment.procedure),
      date: appointment.scheduled_start.slice(0, 10),
      time: appointment.scheduled_start.slice(11, 16),
      notes: appointment.notes ?? "",
    };
  }

  function openCreateModal(date: Date, allDay: boolean) {
    const dateValue = toDateInputValue(date);
    const timeValue = allDay ? getSuggestedTime(date, defaultUnit, "") : `${`${date.getHours()}`.padStart(2, "0")}:${`${date.getMinutes()}`.padStart(2, "0")}`;
    setDraft({
      unit: defaultUnit,
      professional: "",
      patient: "",
      procedure: "",
      date: dateValue,
      time: timeValue,
      notes: "",
    });
    setAvailability([]);
    setSelectedAppointmentId(null);
    setModalMode("create");
    setModalOpen(true);
  }

  function openViewModal(appointmentId: number) {
    setSelectedAppointmentId(appointmentId);
    setModalMode("view");
    setAvailability([]);
    setModalOpen(true);
  }

  function openEditMode() {
    if (!selectedAppointment) return;
    setDraft(buildDraftFromAppointment(selectedAppointment));
    setAvailability([]);
    setModalMode("edit");
  }

  function closeModal() {
    setModalOpen(false);
    setAvailability([]);
    setLoadingAvailability(false);
  }

  async function handleLoadAvailability() {
    if (!draft.unit || !draft.professional || !draft.procedure || !draft.date) return;
    setLoadingAvailability(true);
    try {
      const slots = await onFetchAvailability({
        professional: Number(draft.professional),
        unit: Number(draft.unit),
        procedure: Number(draft.procedure),
        date: draft.date,
      });
      setAvailability(slots);
    } finally {
      setLoadingAvailability(false);
    }
  }

  async function handleCreate() {
    await onCreateAppointment({
      unit: Number(draft.unit),
      professional: Number(draft.professional),
      patient: Number(draft.patient),
      procedure: Number(draft.procedure),
      scheduled_start: toIso(draft.date, draft.time),
      notes: draft.notes,
      source: "manual",
    });
    closeModal();
  }

  async function handleUpdate() {
    if (!selectedAppointment) return;
    await onUpdateAppointment(selectedAppointment.id, {
      unit: Number(draft.unit),
      professional: Number(draft.professional),
      patient: Number(draft.patient),
      procedure: Number(draft.procedure),
      scheduled_start: toIso(draft.date, draft.time),
      notes: draft.notes,
      source: selectedAppointment.source ?? "manual",
    });
    setModalMode("view");
  }

  async function handleDelete() {
    if (!selectedAppointment) return;
    if (!window.confirm("Deseja remover esta consulta da agenda?")) return;
    await onDeleteAppointment(selectedAppointment);
    closeModal();
  }

  const modalTitle =
    modalMode === "create"
      ? "Nova consulta"
      : modalMode === "edit"
        ? "Editar consulta"
        : "Detalhes da consulta";

  const canShowForm = modalMode === "create" || modalMode === "edit";

  return (
    <div className="space-y-6">
      <ShellCard
        title="Agenda"
        subtitle={`Visualize a operação por semana ou mês, clique nos horários para criar consultas e acompanhe os retornos dos últimos ${APPOINTMENT_HISTORY_DAYS} dias.`}
      >
        <AppointmentCalendar
          appointments={appointments}
          calendarView={calendarView}
          calendarTitle={calendarTitle}
          loading={loadingAppointments}
          slotMinTime={slotBounds.slotMinTime}
          slotMaxTime={slotBounds.slotMaxTime}
          onCalendarViewChange={setCalendarView}
          onRangeChange={async (range) => {
            setCalendarTitle(range.title);
            await onLoadAppointments(range.start, range.end);
          }}
          onDateSelect={openCreateModal}
          onEventSelect={openViewModal}
        />
      </ShellCard>

      <Modal
        open={modalOpen}
        title={modalTitle}
        description={
          modalMode === "create"
            ? "Complete os dados para incluir a consulta diretamente na agenda."
            : modalMode === "edit"
              ? "Ajuste os dados da consulta e salve para atualizar a agenda imediatamente."
              : "Confira os principais dados da consulta e use os atalhos para agir rapidamente."
        }
        onClose={closeModal}
      >
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <IconButton label="Visualizar consulta" active={modalMode === "view"} onClick={() => setModalMode("view")} disabled={!selectedAppointment}>
                <Eye size={18} />
              </IconButton>
              <IconButton label="Editar consulta" active={modalMode === "edit"} onClick={openEditMode} disabled={!selectedAppointment}>
                <Pencil size={18} />
              </IconButton>
            </div>

            {selectedAppointment ? (
              <div className="flex flex-wrap gap-2">
                {selectedAppointment.status === "scheduled" ? (
                  <ActionButton variant="secondary" onClick={() => onConfirm(selectedAppointment)}>
                    Confirmar
                  </ActionButton>
                ) : null}
                <ActionButton variant="ghost" onClick={() => onStatus(selectedAppointment, "completed")}>
                  Concluir
                </ActionButton>
                <ActionButton variant="ghost" onClick={() => onStatus(selectedAppointment, "no_show")}>
                  Marcar falta
                </ActionButton>
                {selectedAppointment.status !== "canceled" ? (
                  <ActionButton variant="ghost" onClick={() => onCancel(selectedAppointment)}>
                    Cancelar
                  </ActionButton>
                ) : null}
                <ActionButton variant="ghost" onClick={handleDelete}>
                  Excluir
                </ActionButton>
              </div>
            ) : null}
          </div>

          {canShowForm ? (
            <section className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Label>
                  Unidade
                  <Select value={draft.unit} onChange={(event) => setDraft((current) => ({ ...current, unit: event.target.value }))}>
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
                  <Select value={draft.professional} onChange={(event) => setDraft((current) => ({ ...current, professional: event.target.value }))}>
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
                  <Select value={draft.patient} onChange={(event) => setDraft((current) => ({ ...current, patient: event.target.value }))}>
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
                  <Select value={draft.procedure} onChange={(event) => setDraft((current) => ({ ...current, procedure: event.target.value }))}>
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
                  <Input type="date" value={draft.date} onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))} />
                </Label>
                <Label>
                  Horário
                  <Input type="time" value={draft.time} onChange={(event) => setDraft((current) => ({ ...current, time: event.target.value }))} />
                </Label>
              </div>

              <Label>
                Observações
                <Textarea value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Contexto da consulta, orientações ou recados internos." />
              </Label>

              <div className="flex flex-wrap gap-3">
                <ActionButton variant="secondary" onClick={handleLoadAvailability} disabled={loadingAvailability}>
                  {loadingAvailability ? "Consultando horários..." : "Buscar horários disponíveis"}
                </ActionButton>
                <ActionButton onClick={modalMode === "create" ? handleCreate : handleUpdate}>
                  {modalMode === "create" ? "Criar consulta" : "Salvar alterações"}
                </ActionButton>
              </div>

              {availability.length ? (
                <section className="rounded-[24px] border border-[var(--line)] bg-white/75 p-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Horários disponíveis</h3>
                  <div className="flex flex-wrap gap-2">
                    {availability.map((slot) => (
                      <button
                        key={slot.start}
                        type="button"
                        onClick={() =>
                          setDraft((current) => ({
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
            </section>
          ) : selectedAppointment ? (
            <section className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Paciente</p>
                  <p className="mt-2 text-lg font-semibold">{selectedAppointment.patient_name}</p>
                </article>
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Profissional</p>
                  <p className="mt-2 text-lg font-semibold">{selectedAppointment.professional_name}</p>
                </article>
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Procedimento</p>
                  <p className="mt-2 text-lg font-semibold">{selectedAppointment.procedure_name}</p>
                </article>
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Status</p>
                  <div className="mt-2">
                    <StatusPill status={selectedAppointment.status} label={selectedAppointment.status_label} />
                  </div>
                </article>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Data e horário</p>
                  <p className="mt-3 text-lg font-semibold">{formatDateTime(selectedAppointment.scheduled_start)}</p>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Término previsto às {formatTime(selectedAppointment.scheduled_end)}.
                  </p>
                </article>
                <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Origem</p>
                  <p className="mt-3 text-lg font-semibold">{getSourceLabel(selectedAppointment.source, selectedAppointment.source_label)}</p>
                  <p className="mt-1 text-sm text-[var(--muted)]">Unidade: {selectedAppointment.unit_name}</p>
                </article>
              </div>

              <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Observações</p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--foreground)]">
                  {selectedAppointment.notes || "Nenhuma observação registrada."}
                </p>
                {selectedAppointment.cancellation_reason ? (
                  <p className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                    Motivo do cancelamento: {selectedAppointment.cancellation_reason}
                  </p>
                ) : null}
              </article>

              <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Histórico da consulta</p>
                <div className="mt-4 space-y-3">
                  {selectedAppointment.history?.length ? (
                    selectedAppointment.history.map((item) => (
                      <div key={item.id} className="rounded-2xl border border-[var(--line)] bg-white/80 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-sm text-[var(--foreground)]">{item.actor_name || "Sistema"}</strong>
                          <span className="text-xs text-[var(--muted)]">{formatDateTime(item.created_at)}</span>
                        </div>
                        <p className="mt-2 text-sm text-[var(--foreground)]">
                          {item.from_status || item.to_status
                            ? `${getAppointmentStatusLabel(item.from_status, item.from_status) || "Status inicial"} → ${getAppointmentStatusLabel(item.to_status, item.to_status)}`
                            : "Atualização registrada"}
                        </p>
                        {item.notes ? <p className="mt-1 text-sm text-[var(--muted)]">{item.notes}</p> : null}
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-[var(--muted)]">Ainda não há movimentações registradas para esta consulta.</p>
                  )}
                </div>
              </article>
            </section>
          ) : (
            <section className="rounded-[24px] border border-dashed border-[var(--line)] bg-white/60 p-6 text-sm text-[var(--muted)]">
              Selecione uma consulta na agenda para visualizar os detalhes ou alterar os dados.
            </section>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
            <p className="text-sm text-[var(--muted)]">
              Consultas passadas seguem visíveis na operação por {APPOINTMENT_HISTORY_DAYS} dias e as mudanças aparecem imediatamente na agenda.
            </p>
            <div className="flex flex-wrap gap-2">
              {modalMode === "view" && selectedAppointment ? (
                <ActionButton variant="ghost" onClick={openEditMode}>
                  Editar consulta
                </ActionButton>
              ) : null}
              {modalMode === "view" && !selectedAppointment ? (
                <ActionButton variant="ghost" onClick={() => openCreateModal(new Date(), true)}>
                  Nova consulta
                </ActionButton>
              ) : null}
            </div>
          </footer>
        </div>
      </Modal>
    </div>
  );
}
