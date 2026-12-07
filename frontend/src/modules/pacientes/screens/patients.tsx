"use client";

import { useState } from "react";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Fault,
  Field,
  FormDialog,
  Icon,
  Input,
  Items,
  Combobox,
  SkeletonText,
  StatusBadge,
  Tabs,
  Toast,
} from "@/design-system";
import { options } from "@/shared/forms";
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
  initialSearch = "",
}: {
  actor: Actor;
  writable: boolean;
  zone: string;
  /** Termo vindo da busca da barra superior. */
  initialSearch?: string;
}) {
  const [term, setTerm] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [dentist, setDentist] = useState("");
  const [offset, setOffset] = useState(0);
  const [id, setId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string>();
  const [toast, setToast] = useState(0);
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
  function added(patientId: string, repeated: boolean) {
    saved(patientId, repeated);
    // O telefone repetido é um aviso a ler com calma; o cadastro simples vira aviso passageiro.
    if (!repeated) {
      setMessage(undefined);
      setToast((count) => count + 1);
    }
  }
  return (
    <>
      <Card
        title="Buscar pacientes"
        actions={
          editable ? (
            <Button
              size="sm"
              onClick={() => {
                setCreating(true);
                setMessage(undefined);
              }}
            >
              <Icon name="mais" />
              Adicionar paciente
            </Button>
          ) : undefined
        }
      >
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
            <Field label="Filtrar por dentista">
              {(control) => (
                <Combobox
                  {...control}
                  value={dentist}
                  onChange={(next) => {
                    setDentist(next);
                    setOffset(0);
                  }}
                  options={[
                    { value: "", label: "Todos" },
                    ...options(dentists.data),
                  ]}
                />
              )}
            </Field>
          ) : null}
          <Button type="submit">Buscar</Button>
        </form>
        {rows.pending ? <SkeletonText /> : null}
        <Fault error={rows.error ?? dentists.error ?? plans.error} />
        <Items items={rows.data}>
          {(patients) => (
            <ul className="records">
              {patients.map((patient) => (
                <li key={patient.id}>
                  <span className="who">
                    <Avatar name={patient.name} size="sm" />
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-current={patient.id === id ? "true" : undefined}
                      onClick={() => {
                        setId(patient.id);
                        setCreating(false);
                        setMessage(undefined);
                      }}
                    >
                      {patient.name}
                    </Button>
                  </span>
                  <span className="who">
                    <small>{patient.cpfMasked}</small>
                    <StatusBadge status={patient.state} />
                  </span>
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
      {message ? <Alert tone="success">{message}</Alert> : null}
      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Novo paciente"
      >
        <PatientForm
          admin={actor.role === "admin"}
          dentists={dentists.data}
          plans={plans.data}
          onSave={added}
          onOpen={openPatient}
        />
      </FormDialog>
      {toast ? (
        <Toast key={toast} onDone={() => setToast(0)}>
          {patientSavedMessage(false)}
        </Toast>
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
