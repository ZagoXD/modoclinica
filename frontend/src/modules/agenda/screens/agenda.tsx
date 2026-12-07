"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Fault,
  Field,
  FormDialog,
  Icon,
  Combobox,
  SkeletonText,
  Toast,
} from "@/design-system";
import { options } from "@/shared/forms";
import type { Actor, Visit } from "@/shared/api";
import { dayAt, statuses } from "@/shared/lib";
import { useAgenda, useAgendaReferences } from "../api/schedule";
import { transitions } from "../model/schedule";
import { Blocks } from "../ui/blocks";
import { DayGrid } from "../ui/day-grid";
import { Booking } from "../ui/booking";
import { VisitPanel } from "../ui/visit-panel";
import { WeekNavigator } from "../ui/week-navigator";

/** Tira o #nova-consulta do endereço, para que recarregar não reabra o cadastro. */
function clearShortcut() {
  if (window.location.hash)
    history.replaceState(
      history.state,
      "",
      window.location.pathname + window.location.search,
    );
}

export function Agenda({
  actor,
  writable,
  zone,
}: {
  actor: Actor;
  writable: boolean;
  zone: string;
}) {
  const today = dayAt(zone);
  const [day, setDay] = useState(today);
  const [dentist, setDentist] = useState("");
  const [unit, setUnit] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Visit>();
  const [edit, setEdit] = useState(false);
  const [success, setSuccess] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);
  const canBook = actor.role !== "dentist";
  // O atalho "Nova consulta" do painel chega com #nova-consulta e já abre o cadastro.
  const [booking, setBooking] = useState(
    () =>
      canBook &&
      writable &&
      typeof window !== "undefined" &&
      window.location.hash === "#nova-consulta",
  );
  const [booked, setBooked] = useState(0);
  const visits = useAgenda(day, zone, dentist, unit, status);
  const { dentists, units, procedures } = useAgendaReferences(canBook);
  function chooseDay(value: string) {
    setDay(value);
    setSelected(undefined);
    setEdit(false);
    setSuccess("");
  }
  function saved(visit: Visit) {
    setSelected(visit);
    setHistoryVersion((version) => version + 1);
    visits.reload();
    setEdit(false);
    setSuccess("Consulta salva.");
  }
  function added(visit: Visit) {
    setBooking(false);
    setSelected(visit);
    setHistoryVersion((version) => version + 1);
    visits.reload();
    setEdit(false);
    setSuccess("");
    setBooked((count) => count + 1);
    clearShortcut();
  }
  return (
    <>
      <Card
        title="Calendário diário"
        actions={
          canBook && writable ? (
            <Button size="sm" onClick={() => setBooking(true)}>
              <Icon name="mais" />
              Nova consulta
            </Button>
          ) : undefined
        }
      >
        <WeekNavigator day={day} today={today} onChange={chooseDay} />
        <div className="form-grid agenda-filters">
          {canBook ? (
            <Field label="Dentista">
              {(control) => (
                <Combobox
                  {...control}
                  value={dentist}
                  onChange={setDentist}
                  options={[
                    { value: "", label: "Todos" },
                    ...options(dentists.data),
                  ]}
                />
              )}
            </Field>
          ) : null}
          <Field label="Unidade">
            {(control) => (
              <Combobox
                {...control}
                value={unit}
                onChange={setUnit}
                options={[
                  { value: "", label: "Todas" },
                  ...options(units.data),
                ]}
              />
            )}
          </Field>
          <Field label="Situação">
            {(control) => (
              <Combobox
                {...control}
                value={status}
                onChange={setStatus}
                options={[
                  { value: "", label: "Todas" },
                  ...Object.keys(transitions).map((code) => ({
                    value: code,
                    label: statuses[code],
                  })),
                ]}
              />
            )}
          </Field>
        </div>
        {visits.pending ? <SkeletonText /> : null}
        <Fault
          error={
            visits.error ?? dentists.error ?? units.error ?? procedures.error
          }
        />
        {visits.data ? (
          <>
            {visits.data.length ? null : (
              <p className="muted agenda-empty">
                Sem consultas para os filtros escolhidos.
              </p>
            )}
            <DayGrid
              visits={visits.data}
              zone={zone}
              isToday={day === today}
              onSelect={(visit) => {
                setSelected(visit);
                setEdit(false);
                setSuccess("");
              }}
            />
          </>
        ) : null}
      </Card>
      {success ? <Alert tone="success">{success}</Alert> : null}
      {selected ? (
        <Card title={"Consulta de " + selected.patientName}>
          <VisitPanel
            key={selected.id + ":" + historyVersion}
            visit={selected}
            writable={writable}
            canBook={canBook}
            isAdmin={actor.role === "admin"}
            zone={zone}
            onChanged={saved}
          />
          {canBook &&
          writable &&
          ["scheduled", "confirmed"].includes(selected.status) ? (
            <Button variant="secondary" onClick={() => setEdit(!edit)}>
              {edit ? "Fechar edição" : "Editar ou remarcar"}
            </Button>
          ) : null}
          {edit ? (
            <Booking
              key={selected.id}
              appointment={selected}
              day={day}
              zone={zone}
              dentists={dentists.data}
              units={units.data}
              procedures={procedures.data}
              onSaved={saved}
            />
          ) : null}
        </Card>
      ) : null}
      <FormDialog
        open={booking}
        onClose={() => {
          setBooking(false);
          clearShortcut();
        }}
        title="Nova consulta"
        description="Escolha o dentista e as condições para ver os horários livres e o preço."
        steps
      >
        <Booking
          day={day}
          zone={zone}
          dentists={dentists.data}
          units={units.data}
          procedures={procedures.data}
          onSaved={added}
        />
      </FormDialog>
      {booked ? (
        <Toast key={booked} onDone={() => setBooked(0)}>
          Consulta salva.
        </Toast>
      ) : null}
      <Blocks
        actor={actor}
        dentists={dentists.data}
        units={units.data}
        day={day}
        zone={zone}
        writable={writable}
      />
    </>
  );
}
