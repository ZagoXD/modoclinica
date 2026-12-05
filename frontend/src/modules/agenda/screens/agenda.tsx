"use client";

import { useState } from "react";
import {
  Button,
  Card,
  Fault,
  Items,
  Select,
  SkeletonText,
  StatusBadge,
} from "@/design-system";
import type { Actor, Visit } from "@/shared/api";
import { dayAt, statuses } from "@/shared/lib";
import { useAgenda, useAgendaReferences } from "../api/schedule";
import { transitions } from "../model/schedule";
import { Blocks } from "../ui/blocks";
import { Booking } from "../ui/booking";
import { VisitPanel } from "../ui/visit-panel";
import { WeekNavigator } from "../ui/week-navigator";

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
  const visits = useAgenda(day, zone, dentist, unit, status);
  const { dentists, units, procedures } = useAgendaReferences(canBook);
  const time = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  });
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
  return (
    <>
      <Card title="Calendário diário">
        <WeekNavigator day={day} today={today} onChange={chooseDay} />
        <div className="form-grid agenda-filters">
          {canBook ? (
            <label>
              Dentista
              <Select
                value={dentist}
                onChange={(event) => setDentist(event.target.value)}
              >
                <option value="">Todos</option>
                {dentists.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          <label>
            Unidade
            <Select
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
            >
              <option value="">Todas</option>
              {units.data?.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Situação
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Todas</option>
              {Object.keys(transitions).map((code) => (
                <option key={code} value={code}>
                  {statuses[code]}
                </option>
              ))}
            </Select>
          </label>
        </div>
        {visits.pending ? <SkeletonText /> : null}
        <Fault
          error={
            visits.error ?? dentists.error ?? units.error ?? procedures.error
          }
        />
        <Items
          items={visits.data}
          empty="Sem consultas para os filtros escolhidos."
        >
          {(rows) => (
            <ul className="agenda-timeline">
              {rows.map((visit) => (
                <li key={visit.id}>
                  <time dateTime={visit.start}>
                    {time.format(new Date(visit.start))}
                  </time>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSelected(visit);
                      setEdit(false);
                      setSuccess("");
                    }}
                  >
                    {visit.patientName}
                  </Button>
                  <StatusBadge status={visit.status} />
                </li>
              ))}
            </ul>
          )}
        </Items>
      </Card>
      {success ? <p role="status">{success}</p> : null}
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
      {canBook && writable ? (
        <Card title="Nova consulta">
          <Booking
            key={day}
            day={day}
            zone={zone}
            dentists={dentists.data}
            units={units.data}
            procedures={procedures.data}
            onSaved={saved}
          />
        </Card>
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
