"use client";

import { useState } from "react";
import {
  Button,
  Card,
  Fault,
  Input,
  Items,
  Select,
  SkeletonText,
  StatusBadge,
  Tabs,
} from "@/design-system";
import { ApiError, type Actor } from "@/shared/api";
import {
  usePatientRecord,
  usePatientList,
  usePatientReferences,
} from "../api/patients";
import {
  canEditPatient,
  canReadNotes,
  patientSavedMessage,
} from "../model/permissions";
import { Contacts } from "../ui/contacts";
import { History } from "../ui/history";
import { Notes } from "../ui/notes";
import { PatientForm } from "../ui/patient-form";

export function Patients({
  actor,
  writable,
  zone,
}: {
  actor: Actor;
  writable: boolean;
  zone: string;
}) {
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [dentist, setDentist] = useState("");
  const [offset, setOffset] = useState(0);
  const [id, setId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string>();
  const editable = canEditPatient(actor, writable);
  const rows = usePatientList(search, offset, dentist);
  const record = usePatientRecord(id);
  const { dentists, plans } = usePatientReferences(editable);
  function openPatient(patientId: string) {
    setId(patientId);
    setCreating(false);
    setMessage(undefined);
  }
  function saved(patientId: string, repeated: boolean) {
    setMessage(patientSavedMessage(repeated));
    setId(patientId);
    setCreating(false);
    rows.reload();
    record.reload();
  }
  return (
    <>
      <Card title="Buscar pacientes">
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(term);
            setOffset(0);
          }}
        >
          <label>
            Nome, CPF ou telefone
            <Input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
            />
          </label>
          {actor.role !== "dentist" ? (
            <label>
              Filtrar por dentista
              <Select
                value={dentist}
                onChange={(event) => {
                  setDentist(event.target.value);
                  setOffset(0);
                }}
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
          <Button type="submit">Buscar</Button>
        </form>
        {editable ? (
          <Button
            onClick={() => {
              setId(undefined);
              setCreating(true);
              setMessage(undefined);
            }}
          >
            Adicionar paciente
          </Button>
        ) : null}
        {rows.pending ? <SkeletonText /> : null}
        <Fault error={rows.error ?? dentists.error ?? plans.error} />
        <Items items={rows.data}>
          {(patients) => (
            <ul className="records">
              {patients.map((patient) => (
                <li key={patient.id}>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setId(patient.id);
                      setCreating(false);
                      setMessage(undefined);
                    }}
                  >
                    {patient.name}
                  </Button>
                  <small>
                    <StatusBadge status={patient.state} /> {patient.cpfMasked}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <div className="actions">
          {offset > 0 ? (
            <Button
              variant="secondary"
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              Página anterior
            </Button>
          ) : null}
          {rows.data?.length === 50 ? (
            <Button variant="secondary" onClick={() => setOffset(offset + 50)}>
              Próxima página
            </Button>
          ) : null}
        </div>
      </Card>
      {message ? <p role="status">{message}</p> : null}
      {creating ? (
        <Card title="Novo paciente">
          <PatientForm
            admin={actor.role === "admin"}
            dentists={dentists.data}
            plans={plans.data}
            onSave={saved}
            onOpen={openPatient}
          />
        </Card>
      ) : null}
      {record.pending ? <SkeletonText /> : null}
      <Fault error={record.error} />
      {record.data && id ? (
        <Card title={record.data.patient.name}>
          <Tabs
            key={id}
            label="Ficha do paciente"
            items={[
              {
                id: "dados",
                label: "Dados",
                content: editable ? (
                  <PatientForm
                    patient={record.data}
                    plans={plans.data}
                    admin={actor.role === "admin"}
                    onSave={saved}
                    onOpen={openPatient}
                  />
                ) : (
                  <p>
                    {record.data.patient.phone ?? "Sem telefone"} ·{" "}
                    <StatusBadge status={record.data.patient.state} />
                  </p>
                ),
              },
              {
                id: "responsaveis",
                label: "Responsáveis",
                content: (
                  <Contacts
                    path={`/patients/${id}/responsibles`}
                    editable={editable}
                  />
                ),
              },
              ...(canReadNotes(actor)
                ? [
                    {
                      id: "notas",
                      label: "Notas internas",
                      content: (
                        <Notes
                          path={`/patients/${id}/notes`}
                          actor={actor}
                          writable={writable}
                          zone={zone}
                        />
                      ),
                    },
                  ]
                : []),
              {
                id: "historico",
                label: "Histórico",
                content: <History patient={record.data.patient} zone={zone} />,
              },
            ]}
          />
        </Card>
      ) : null}
      {record.error instanceof ApiError && record.error.status === 401 ? (
        <p>Entre novamente para continuar.</p>
      ) : null}
    </>
  );
}
