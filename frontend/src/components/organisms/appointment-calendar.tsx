"use client";

import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";

import { Appointment } from "@/lib/api";
import { ActionButton } from "@/components/atoms/action-button";
import { IconButton } from "@/components/atoms/icon-button";
import { getAppointmentStatusLabel } from "@/lib/presentation";
import { classNames, formatTime } from "@/lib/utils";

type CalendarViewMode = "dayGridMonth" | "timeGridWeek";

export function AppointmentCalendar({
  appointments,
  calendarView,
  calendarTitle,
  loading,
  slotMinTime,
  slotMaxTime,
  onCalendarViewChange,
  onRangeChange,
  onDateSelect,
  onEventSelect,
}: {
  appointments: Appointment[];
  calendarView: CalendarViewMode;
  calendarTitle: string;
  loading: boolean;
  slotMinTime: string;
  slotMaxTime: string;
  onCalendarViewChange: (view: CalendarViewMode) => void;
  onRangeChange: (range: { start: string; end: string; title: string }) => void;
  onDateSelect: (value: Date, allDay: boolean) => void;
  onEventSelect: (appointmentId: number) => void;
}) {
  const calendarRef = useRef<FullCalendar | null>(null);
  const lastRangeRef = useRef("");

  useEffect(() => {
    const calendarApi = calendarRef.current?.getApi();
    if (!calendarApi) return;
    if (calendarApi.view.type !== calendarView) {
      calendarApi.changeView(calendarView);
    }
  }, [calendarView]);

  function navigateCalendar(action: "prev" | "next" | "today") {
    const calendarApi = calendarRef.current?.getApi();
    if (!calendarApi) return;

    if (action === "prev") {
      calendarApi.prev();
      return;
    }

    if (action === "next") {
      calendarApi.next();
      return;
    }

    calendarApi.today();
  }

  const eventClasses: Record<string, string> = {
    scheduled: "border-amber-300 bg-amber-50 text-amber-950",
    confirmed: "border-emerald-300 bg-emerald-50 text-emerald-950",
    canceled: "border-rose-300 bg-rose-50 text-rose-950",
    completed: "border-slate-300 bg-slate-100 text-slate-800",
    no_show: "border-orange-300 bg-orange-50 text-orange-900",
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Agenda clínica</p>
          <h3 className="mt-2 font-[var(--font-serif)] text-3xl text-[var(--foreground)]">{calendarTitle}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <IconButton label="Voltar período" onClick={() => navigateCalendar("prev")}>
            <ChevronLeft size={18} />
          </IconButton>
          <IconButton label="Avançar período" onClick={() => navigateCalendar("next")}>
            <ChevronRight size={18} />
          </IconButton>
          <ActionButton variant="ghost" onClick={() => navigateCalendar("today")}>
            Hoje
          </ActionButton>
          <ActionButton variant={calendarView === "timeGridWeek" ? "secondary" : "ghost"} onClick={() => onCalendarViewChange("timeGridWeek")}>
            Semanal
          </ActionButton>
          <ActionButton variant={calendarView === "dayGridMonth" ? "secondary" : "ghost"} onClick={() => onCalendarViewChange("dayGridMonth")}>
            Mensal
          </ActionButton>
        </div>
      </header>

      <div className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-white/80 p-2 shadow-[var(--shadow)]">
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView={calendarView}
          locale={ptBrLocale}
          headerToolbar={false}
          height="auto"
          firstDay={1}
          allDaySlot={false}
          selectable={false}
          nowIndicator
          dayMaxEventRows={3}
          slotMinTime={slotMinTime}
          slotMaxTime={slotMaxTime}
          events={appointments.map((appointment) => ({
            id: String(appointment.id),
            title: appointment.patient_name ?? "Consulta",
            start: appointment.scheduled_start,
            end: appointment.scheduled_end,
            extendedProps: { appointment },
            className: "odonto-event-reset",
          }))}
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          datesSet={(info) => {
            const nextRangeKey = [info.view.type, info.startStr, info.endStr, info.view.title].join("|");
            if (lastRangeRef.current === nextRangeKey) {
              return;
            }
            lastRangeRef.current = nextRangeKey;
            onRangeChange({
              start: info.startStr,
              end: info.endStr,
              title: info.view.title,
            });
          }}
          dateClick={(info) => onDateSelect(info.date, info.allDay)}
          eventClick={(info) => onEventSelect(Number(info.event.id))}
          eventContent={(eventInfo) => {
            const appointment = eventInfo.event.extendedProps.appointment as Appointment;
            const compact = eventInfo.view.type === "dayGridMonth";
            return (
              <article
                className={classNames(
                  "flex h-full w-full flex-col gap-1 rounded-2xl border px-2.5 py-2 text-left",
                  eventClasses[appointment.status] ?? "border-slate-200 bg-slate-50 text-slate-900",
                )}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-75">{formatTime(appointment.scheduled_start)}</span>
                <strong className={classNames("block leading-tight", compact ? "text-xs" : "text-sm")}>{appointment.patient_name}</strong>
                <span className={classNames("leading-tight opacity-80", compact ? "text-[11px]" : "text-xs")}>
                  {compact ? appointment.professional_name : appointment.procedure_name}
                </span>
                {!compact ? <span className="text-[11px] font-medium opacity-70">{getAppointmentStatusLabel(appointment.status, appointment.status_label)}</span> : null}
              </article>
            );
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--muted)]">
        <p>Clique em um horário ou em um dia para abrir o cadastro de uma nova consulta já com data e hora sugeridas.</p>
        {loading ? <p>Atualizando agenda...</p> : null}
      </div>
    </section>
  );
}
