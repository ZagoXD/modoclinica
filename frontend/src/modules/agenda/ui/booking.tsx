"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Fault,
  Input,
  Select,
  SkeletonText,
} from "@/design-system";
import { ApiError, type Entity, type Visit } from "@/shared/api";
import { ActionForm, field, nullable, options, text } from "@/shared/forms";
import { dateTime, dayAt, money } from "@/shared/lib";
import {
  checkAvailability,
  saveVisit,
  useBookingPatients,
} from "../api/schedule";
import {
  type Availability,
  type VisitDraft,
  modes,
  origins,
} from "../model/schedule";

export function Booking({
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
  const [availability, setAvailability] = useState<
    Availability & { reservationError?: ApiError }
  >();
  const [patientSearch, setPatientSearch] = useState("");
  const [patientTerm, setPatientTerm] = useState("");
  const selectedPatients = useBookingPatients(dentist, patientSearch);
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
        <Select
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
        </Select>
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
            <Input
              value={patientTerm}
              onChange={(event) => setPatientTerm(event.target.value)}
            />
          </label>
          <Button type="submit" variant="secondary">
            Filtrar
          </Button>
        </form>
      ) : null}
      {selectedPatients.pending ? <SkeletonText /> : null}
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
          const result = await checkAvailability({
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
          <Badge tone="info">
            {availability.quote.mode === "insurance"
              ? "Convênio"
              : "Particular"}
          </Badge>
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
                  const visit = await saveVisit(appointment?.id, {
                    ...booking,
                    start: text(data, "start"),
                    quoteKey: availability.quote.key,
                  });
                  setAvailability(undefined);
                  onSaved(visit);
                } catch (error) {
                  if (error instanceof ApiError) {
                    setAvailability({
                      quote: error.details.quote ?? availability.quote,
                      slots: error.details.alternatives ?? availability.slots,
                      reservationError: error,
                    });
                  }
                  throw error;
                }
              }}
            />
          ) : (
            <>
              <Fault error={availability.reservationError} />
              <p>
                Nenhum horário disponível. Revise o dia ou as condições da
                consulta.
              </p>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
