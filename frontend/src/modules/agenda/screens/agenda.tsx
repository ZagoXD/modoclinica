"use client";

import { useState } from "react";
import { Card, Fault, Items, Wait } from "@/design-system";
import type { Patient } from "@/modules/pacientes";
import {
  type Actor,
  api,
  ApiError,
  type Entity,
  type Quote,
  type Slot,
  useResource,
  type Visit,
  type VisitContext,
} from "@/shared/api";
import {
  ActionForm,
  choices,
  field,
  nullable,
  type Option,
  options,
  text,
} from "@/shared/forms";
import { dateTime, dayAt, instantAt, money, statuses } from "@/shared/lib";

function followingDay(day: string) {
  const next = new Date(day + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

const modes = choices({ private: "Particular", insurance: "Convênio" });
const origins = choices({
  manual: "Manual",
  phone: "Telefone",
  in_person: "Presencial",
  whatsapp: "WhatsApp",
});
type HistoryEvent = {
  id: number;
  action: string;
  status: string;
  reason: string | null;
  createdAt: string;
  actorName: string | null;
  prior: string | null;
  updated: string | null;
};
type Block = Slot & { id: string; unitId: string | null; reason: string };
type VisitDraft = {
  context: VisitContext;
  source: string;
  notes: string | null;
};
type Availability = { quote: Quote; slots: Slot[] };

const transitions: Record<string, Option[]> = {
  scheduled: [
    { value: "confirm", label: "Confirmar" },
    { value: "cancel", label: "Cancelar" },
    { value: "complete", label: "Concluir" },
    { value: "absent", label: "Marcar falta" },
  ],
  confirmed: [
    { value: "cancel", label: "Cancelar" },
    { value: "complete", label: "Concluir" },
    { value: "absent", label: "Marcar falta" },
  ],
  cancelled: [{ value: "restore", label: "Corrigir e restaurar" }],
  completed: [{ value: "restore", label: "Corrigir e restaurar" }],
  absent: [{ value: "restore", label: "Corrigir e restaurar" }],
};

function Booking({
  day,
  zone,
  dentists,
  units,
  procedures,
  appointment,
  onSaved,
}: {
  day: string;
  zone: string;
  dentists?: Entity[];
  units?: Entity[];
  procedures?: Entity[];
  appointment?: Visit;
  onSaved: (visit: Visit) => void;
}) {
  const [dentist, setDentist] = useState(appointment?.dentistId ?? "");
  const [booking, setBooking] = useState<VisitDraft>();
  const [availability, setAvailability] = useState<Availability>();
  const patients = useResource<Patient[]>(
    dentist
      ? "/patients?" +
          new URLSearchParams({ dentistId: dentist, state: "active" })
      : null,
  );
  const [patientSearch, setPatientSearch] = useState("");
  const [patientTerm, setPatientTerm] = useState("");
  const matchingPatients = useResource<Patient[]>(
    dentist && patientSearch ? "/patients/search" : null,
    { dentistId: dentist, state: "active", search: patientSearch },
  );
  const selectedPatients = patientSearch ? matchingPatients : patients;
  const fields = [
    field("patientId", "Paciente da consulta", {
      options: options(selectedPatients.data),
      required: true,
      initial: appointment?.patientId,
    }),
    field("unitId", "Unidade da consulta", {
      options: options(units?.filter(({ active }) => active)),
      required: true,
      initial: appointment?.unitId,
    }),
    field("procedureId", "Procedimento da consulta", {
      options: options(procedures?.filter(({ active }) => active)),
      required: true,
      initial: appointment?.procedureId,
    }),
    field("mode", "Modalidade", {
      options: modes,
      required: true,
      initial: appointment?.mode,
    }),
    field("day", "Data da consulta", {
      type: "date",
      required: true,
      initial: appointment ? dayAt(zone, new Date(appointment.start)) : day,
    }),
    field("source", "Origem", {
      options: origins,
      required: true,
      initial: appointment?.source ?? "manual",
    }),
    field("notes", "Observação da consulta", {
      type: "textarea",
      initial: appointment?.notes,
    }),
  ];
  return (
    <>
      <label>
        Dentista da consulta
        <select
          value={dentist}
          onChange={(event) => {
            setDentist(event.target.value);
            setAvailability(undefined);
          }}
        >
          <option value="">Selecione</option>
          {dentists
            ?.filter(({ state }) => state === "active")
            .map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
        </select>
      </label>
      {dentist ? (
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setPatientSearch(patientTerm);
            setAvailability(undefined);
          }}
        >
          <label>
            Filtrar pacientes da consulta
            <input
              value={patientTerm}
              onChange={(event) => setPatientTerm(event.target.value)}
            />
          </label>
          <button className="secondary">Filtrar</button>
        </form>
      ) : null}
      {selectedPatients.pending ? <Wait /> : null}
      <Fault error={selectedPatients.error} />
      <ActionForm
        key={
          dentist + ":" + patientSearch + ":" + Boolean(selectedPatients.data)
        }
        label="Consultar horários e preço"
        disabled={!dentist || !selectedPatients.data?.length}
        fields={fields}
        onSubmit={async (data) => {
          setAvailability(undefined);
          const context = {
            dentistId: dentist,
            patientId: text(data, "patientId"),
            unitId: text(data, "unitId"),
            procedureId: text(data, "procedureId"),
            mode: text(data, "mode"),
          };
          const result = await api<Availability>("/availability", "POST", {
            context,
            day: text(data, "day"),
          });
          setBooking({
            context,
            source: text(data, "source"),
            notes: nullable(data, "notes"),
          });
          setAvailability(result);
        }}
      />
      {booking && availability ? (
        <div className="detail">
          <h3>Cotação e horários</h3>
          <p>
            {money(availability.quote.amount)} · {availability.quote.duration}{" "}
            min · {availability.quote.tableName ?? "Preço-base do procedimento"}
            {availability.quote.planName
              ? " · " + availability.quote.planName
              : ""}
          </p>
          {appointment ? (
            <p>
              Ao mover somente o horário, a consulta mantém as condições
              originais de preço e duração.
            </p>
          ) : null}
          {availability.slots.length ? (
            <ActionForm
              fields={[
                field("start", "Horário disponível", {
                  required: true,
                  options: availability.slots.map(({ start }) => ({
                    value: start,
                    label: dateTime(start, zone),
                  })),
                }),
              ]}
              label={appointment ? "Confirmar alteração" : "Reservar consulta"}
              onSubmit={async (data) => {
                try {
                  const visit = await api<Visit>(
                    appointment
                      ? "/appointments/" + appointment.id
                      : "/appointments",
                    appointment ? "PUT" : "POST",
                    {
                      ...booking,
                      start: text(data, "start"),
                      quoteKey: availability.quote.key,
                    },
                  );
                  setAvailability(undefined);
                  onSaved(visit);
                } catch (error) {
                  if (error instanceof ApiError) {
                    setAvailability({
                      quote: error.details.quote ?? availability.quote,
                      slots: error.details.alternatives ?? availability.slots,
                    });
                  }
                  throw error;
                }
              }}
            />
          ) : (
            <p>
              Nenhum horário disponível. Revise o dia ou as condições da
              consulta.
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}

function VisitPanel({
  visit,
  canBook,
  isAdmin,
  writable,
  zone,
  onChanged,
}: {
  visit: Visit;
  canBook: boolean;
  isAdmin: boolean;
  writable: boolean;
  zone: string;
  onChanged: (visit: Visit) => void;
}) {
  const history = useResource<HistoryEvent[]>(
    "/appointments/" + visit.id + "/history",
  );
  const [openedAt] = useState(() => Date.now());
  const actions = (transitions[visit.status] ?? []).filter(
    (action) =>
      (canBook || ["complete", "absent"].includes(action.value)) &&
      (action.value !== "restore" || isAdmin) &&
      (!["complete", "absent"].includes(action.value) ||
        Date.parse(visit.start) <= openedAt),
  );
  return (
    <>
      <p>
        {visit.procedureName} · {visit.dentistName} · {visit.unitName}
      </p>
      <p>
        {dateTime(visit.start, zone)} · {statuses[visit.status]} ·{" "}
        {money(visit.amount)}
      </p>
      {visit.notes ? <p>{visit.notes}</p> : null}
      {writable && actions.length ? (
        <ActionForm
          fields={[
            field("action", "Ação da consulta", {
              options: actions,
              required: true,
            }),
            field("reason", "Motivo da alteração", { type: "textarea" }),
          ]}
          label="Aplicar ação"
          onSubmit={async (data) => {
            const updated = await api<Visit>(
              "/appointments/" + visit.id + "/status",
              "POST",
              {
                action: text(data, "action"),
                reason: nullable(data, "reason"),
              },
            );
            onChanged(updated);
          }}
        />
      ) : null}
      <h3>Linha do tempo</h3>
      {history.pending ? <Wait /> : null}
      <Fault error={history.error} />
      <Items items={history.data} empty="Sem eventos registrados.">
        {(rows) => (
          <ol>
            {rows.map((item) => (
              <li key={item.id}>
                {dateTime(item.createdAt, zone)} ·{" "}
                {statuses[item.status] ?? item.status} ·{" "}
                {item.actorName ?? "Sistema"} {item.reason ?? ""}
                {item.prior || item.updated ? (
                  <details>
                    <summary>Dados anteriores e novos</summary>
                    <p>{item.prior}</p>
                    <p>{item.updated}</p>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Items>
    </>
  );
}

function Blocks({
  actor,
  dentists,
  units,
  day,
  zone,
  writable,
}: {
  actor: Actor;
  dentists?: Entity[];
  units?: Entity[];
  day: string;
  zone: string;
  writable: boolean;
}) {
  const [selectedId, setSelectedId] = useState(actor.dentistId ?? "");
  const blocks = useResource<Block[]>(
    selectedId
      ? "/schedule-blocks?" +
          new URLSearchParams({
            dentistId: selectedId,
            from: instantAt(day, zone),
            until: instantAt(followingDay(day), zone),
          })
      : null,
  );
  const canManage = writable && actor.role !== "reception";
  return (
    <Card title="Bloqueios de agenda">
      {actor.role === "dentist" ? null : (
        <label>
          Dentista do bloqueio
          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            <option value="">Selecione</option>
            {dentists?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {blocks.pending ? <Wait /> : null}
      <Fault error={blocks.error} />
      <Items items={blocks.data} empty="Sem bloqueios neste dia.">
        {(rows) => (
          <ul>
            {rows.map((block) => (
              <li key={block.id}>
                {dateTime(block.start, zone)} – {dateTime(block.end, zone)} ·{" "}
                {block.reason}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {canManage && selectedId ? (
        <>
          <ActionForm
            label="Bloquear horário"
            fields={[
              field("unitId", "Unidade (vazio para todas)", {
                options: options(units),
              }),
              field("start", "Início do bloqueio", {
                type: "datetime-local",
                required: true,
              }),
              field("end", "Fim do bloqueio", {
                type: "datetime-local",
                required: true,
              }),
              field("reason", "Motivo do bloqueio", { required: true }),
            ]}
            onSubmit={async (data) => {
              await api("/schedule-blocks", "POST", {
                dentistId: selectedId,
                unitId: nullable(data, "unitId"),
                start: instantAt(text(data, "start"), zone),
                end: instantAt(text(data, "end"), zone),
                reason: text(data, "reason"),
              });
              blocks.reload();
            }}
          />
          {blocks.data?.length ? (
            <ActionForm
              label="Remover bloqueio"
              fields={[
                field("id", "Bloqueio", {
                  required: true,
                  options: blocks.data.map((block) => ({
                    value: block.id,
                    label: block.reason + " · " + dateTime(block.start, zone),
                  })),
                }),
              ]}
              onSubmit={async (data) => {
                await api("/schedule-blocks/" + text(data, "id"), "DELETE");
                blocks.reload();
              }}
            />
          ) : null}
        </>
      ) : null}
    </Card>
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
  const [day, setDay] = useState(dayAt(zone));
  const [dentist, setDentist] = useState("");
  const [unit, setUnit] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Visit>();
  const [edit, setEdit] = useState(false);
  const [success, setSuccess] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);
  const canBook = actor.role !== "dentist";
  const query = new URLSearchParams({
    from: instantAt(day, zone),
    until: instantAt(followingDay(day), zone),
  });
  if (dentist) query.set("dentistId", dentist);
  if (unit) query.set("unitId", unit);
  if (status) query.set("status", status);
  const visits = useResource<Visit[]>("/appointments?" + query);
  const dentists = useResource<Entity[]>("/dentists");
  const units = useResource<Entity[]>("/units");
  const procedures = useResource<Entity[]>(canBook ? "/procedures" : null);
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
        <div className="form-grid">
          <label>
            Dia da agenda
            <input
              type="date"
              required
              value={day}
              onChange={(event) => {
                if (event.target.value) setDay(event.target.value);
              }}
            />
          </label>
          {canBook ? (
            <label>
              Dentista
              <select
                value={dentist}
                onChange={(event) => setDentist(event.target.value)}
              >
                <option value="">Todos</option>
                {dentists.data?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            Unidade
            <select
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
            >
              <option value="">Todas</option>
              {units.data?.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Situação
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Todas</option>
              {Object.keys(transitions).map((code) => (
                <option key={code} value={code}>
                  {statuses[code]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {visits.pending ? <Wait /> : null}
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
            <ul className="records">
              {rows.map((visit) => (
                <li key={visit.id}>
                  <button
                    className="link-button"
                    onClick={() => {
                      setSelected(visit);
                      setEdit(false);
                      setSuccess("");
                    }}
                  >
                    {visit.patientName}
                  </button>
                  <small>
                    {dateTime(visit.start, zone)} · {statuses[visit.status]}
                  </small>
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
            <button className="secondary" onClick={() => setEdit(!edit)}>
              {edit ? "Fechar edição" : "Editar ou remarcar"}
            </button>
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
