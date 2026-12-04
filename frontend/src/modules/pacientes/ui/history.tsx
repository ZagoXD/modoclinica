"use client";

import { useState } from "react";
import {
  Fault,
  Input,
  Items,
  Section,
  StatusBadge,
  Wait,
} from "@/design-system";
import { dateTime, dayAt } from "@/shared/lib";
import { usePatientHistory } from "../api/patients";
import type { Patient } from "../model/types";

export function History({ patient, zone }: { patient: Patient; zone: string }) {
  const [day, setDay] = useState(dayAt(zone));
  const visits = usePatientHistory(patient.id, day, zone);
  return (
    <Section title="Histórico de consultas" level={3}>
      <label>
        Data do histórico
        <Input
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </label>
      {visits.pending ? <Wait /> : null}
      <Fault error={visits.error} />
      <Items items={visits.data} empty="Sem consultas nesta data.">
        {(rows) => (
          <ul>
            {rows.map((visit) => (
              <li key={visit.id}>
                {dateTime(visit.start, zone)} · {visit.procedureName} ·{" "}
                <StatusBadge status={visit.status} />
              </li>
            ))}
          </ul>
        )}
      </Items>
    </Section>
  );
}
