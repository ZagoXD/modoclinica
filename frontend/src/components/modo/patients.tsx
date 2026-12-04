"use client";

import { useState } from "react";
import {
  ApiError,
  api,
  dateTime,
  dayAt,
  instantAt,
  statuses,
  type Actor,
  type Entity,
  type Visit,
} from "@/lib/modo-api";
import {
  ActionForm,
  Card,
  Fault,
  Items,
  Wait,
  checked,
  choices,
  field,
  nullable,
  options,
  text,
  useResource,
} from "./common";

type Patient = Entity & {
  dentistId: string;
  ageGroup: string;
  cpfMasked?: string;
  planId?: string;
  phone?: string;
  email?: string;
  whatsApp: boolean;
};
type Detail = {
  patient: Patient;
  cpf?: string;
  dateOfBirth?: string;
  card?: string;
};
type Responsible = Entity & {
  relation: string;
  phone?: string;
  email?: string;
  legal: boolean;
  primaryContact: boolean;
};
type Note = {
  id: string;
  body: string;
  authorId?: string;
  authorName?: string;
  parentId?: string;
  createdAt: string;
};
const ageGroups = choices({
  adult: "Adulto",
  minor: "Menor de idade",
  unknown: "Pendente",
});

function PatientForm({
  patient,
  dentists,
  plans,
  admin,
  onSave,
  onOpen,
}: {
  patient?: Detail;
  dentists?: Entity[];
  plans?: Entity[];
  admin: boolean;
  onSave: (id: string, repeated: boolean) => void;
  onOpen: (id: string) => void;
}) {
  const row = patient?.patient;
  const [existing, setExisting] = useState<string>();
  return (
    <>
      <ActionForm
        label={row ? "Salvar paciente" : "Cadastrar paciente"}
        fields={[
          ...(!row
            ? [
                field("dentistId", "Dentista do paciente", {
                  options: options(
                    dentists?.filter(({ state }) => state === "active"),
                  ),
                  required: true,
                }),
              ]
            : []),
          field("name", "Nome do paciente", {
            required: true,
            initial: row?.name,
          }),
          field("ageGroup", "Faixa etária", {
            options: ageGroups,
            initial: row?.ageGroup ?? "adult",
            required: true,
          }),
          field("dateOfBirth", "Data de nascimento", {
            type: "date",
            initial: patient?.dateOfBirth,
          }),
          field("cpf", "CPF", { initial: patient?.cpf }),
          field("phone", "Telefone do paciente", {
            type: "tel",
            initial: row?.phone,
          }),
          field("email", "E-mail do paciente", {
            type: "email",
            initial: row?.email,
          }),
          field("whatsApp", "Preferência por WhatsApp", {
            type: "checkbox",
            initial: row?.whatsApp,
          }),
          field("planId", "Convênio do paciente", {
            options: options(plans),
            initial: row?.planId,
          }),
          field("card", "Carteirinha", { initial: patient?.card }),
          ...(row
            ? [field("clearCard", "Remover carteirinha", { type: "checkbox" })]
            : []),
          field("state", "Situação do paciente", {
            options: choices({
              draft: "Rascunho",
              active: "Ativo",
              ...(admin || row?.state === "inactive"
                ? { inactive: "Inativo" }
                : {}),
            }),
            initial: row?.state ?? "draft",
            required: true,
          }),
        ]}
        onSubmit={async (data) => {
          setExisting(undefined);
          try {
            const result = await api<{ id: string; repeatedPhone: boolean }>(
              row ? "/patients/" + row.id : "/patients",
              row ? "PUT" : "POST",
              {
                dentistId: row?.dentistId ?? text(data, "dentistId"),
                name: text(data, "name"),
                ageGroup: text(data, "ageGroup"),
                dateOfBirth: nullable(data, "dateOfBirth"),
                cpf: nullable(data, "cpf"),
                phone: nullable(data, "phone"),
                email: nullable(data, "email"),
                whatsApp: checked(data, "whatsApp"),
                planId: nullable(data, "planId"),
                card: nullable(data, "card"),
                clearCard: checked(data, "clearCard"),
                state: text(data, "state"),
              },
            );
            onSave(result.id, result.repeatedPhone);
          } catch (error) {
            if (
              error instanceof ApiError &&
              error.details.code === "duplicate_cpf"
            ) {
              setExisting(error.details.patientId);
            }
            throw error;
          }
        }}
      />
      {existing ? (
        <button className="secondary" onClick={() => onOpen(existing)}>
          Abrir cadastro existente
        </button>
      ) : null}
    </>
  );
}

function Contacts({ path, editable }: { path: string; editable: boolean }) {
  const resource = useResource<Responsible[]>(path);
  const [id, setId] = useState<string>();
  const row = resource.data?.find((entry) => entry.id === id);
  return (
    <section>
      <h3>Responsáveis</h3>
      {resource.pending ? <Wait /> : null}
      <Fault error={resource.error} />
      <Items items={resource.data}>
        {(rows) => (
          <ul>
            {rows.map((entry) => (
              <li key={entry.id}>
                {editable ? (
                  <button
                    className="link-button"
                    onClick={() => setId(entry.id)}
                  >
                    {entry.name}
                  </button>
                ) : (
                  entry.name
                )}{" "}
                · {entry.relation}
                {entry.primaryContact ? " · contato principal" : ""}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable ? (
        <>
          {row ? (
            <button className="secondary" onClick={() => setId(undefined)}>
              Novo responsável
            </button>
          ) : null}
          <ActionForm
            key={row?.id ?? "new"}
            label={row ? "Salvar responsável" : "Adicionar responsável"}
            reset={!row}
            fields={[
              field("name", "Nome do responsável", {
                required: true,
                initial: row?.name,
              }),
              field("relation", "Vínculo", {
                required: true,
                initial: row?.relation,
              }),
              field("phone", "Telefone do responsável", {
                type: "tel",
                initial: row?.phone,
              }),
              field("email", "E-mail do responsável", {
                type: "email",
                initial: row?.email,
              }),
              field("legal", "Responsável legal", {
                type: "checkbox",
                initial: row?.legal,
              }),
              field("primaryContact", "Contato principal", {
                type: "checkbox",
                initial: row?.primaryContact,
              }),
              field("active", "Vínculo ativo", {
                type: "checkbox",
                initial: row?.active ?? true,
              }),
            ]}
            onSubmit={async (data) => {
              await api(
                row ? path + "/" + row.id : path,
                row ? "PUT" : "POST",
                {
                  name: text(data, "name"),
                  relation: text(data, "relation"),
                  phone: nullable(data, "phone"),
                  email: nullable(data, "email"),
                  legal: checked(data, "legal"),
                  primaryContact: checked(data, "primaryContact"),
                  active: checked(data, "active"),
                },
              );
              resource.reload();
            }}
          />
        </>
      ) : null}
    </section>
  );
}

function Notes({
  path,
  actor,
  writable,
  zone,
}: {
  path: string;
  actor: Actor;
  writable: boolean;
  zone: string;
}) {
  const notes = useResource<Note[]>(path);
  const originals = notes.data?.filter(
    (note) =>
      !note.parentId && (actor.role === "admin" || note.authorId === actor.id),
  );
  return (
    <section>
      <h3>Notas internas</h3>
      {notes.pending ? <Wait /> : null}
      <Fault error={notes.error} />
      <Items items={notes.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((note) => (
              <li key={note.id}>
                <div>
                  <small>
                    {note.parentId ? "Adendo" : "Nota"} ·{" "}
                    {note.authorName ?? "Autor indisponível"} ·{" "}
                    {dateTime(note.createdAt, zone)}
                  </small>
                  <p>{note.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Items>
      {writable ? (
        <ActionForm
          label="Salvar nota"
          reset
          fields={[
            field("body", "Nota operacional", {
              type: "textarea",
              required: true,
            }),
            field("parentId", "Adendo de uma nota", {
              options:
                originals?.map((note) => ({
                  value: note.id,
                  label: note.body.slice(0, 70),
                })) ?? [],
            }),
          ]}
          onSubmit={async (data) => {
            await api(path, "POST", {
              body: text(data, "body"),
              parentId: nullable(data, "parentId"),
            });
            notes.reload();
          }}
        />
      ) : null}
    </section>
  );
}

function History({ patient, zone }: { patient: Patient; zone: string }) {
  const [day, setDay] = useState(dayAt(zone));
  const end = new Date(day + "T00:00:00Z");
  if (!Number.isNaN(end.getTime())) end.setUTCDate(end.getUTCDate() + 1);
  const visits = useResource<Visit[]>(
    day && !Number.isNaN(end.getTime())
      ? "/appointments?" +
          new URLSearchParams({
            patientId: patient.id,
            from: instantAt(day, zone),
            until: instantAt(end.toISOString().slice(0, 10), zone),
          })
      : null,
  );
  return (
    <section>
      <h3>Histórico de consultas</h3>
      <label>
        Data do histórico
        <input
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
                {statuses[visit.status]}
              </li>
            ))}
          </ul>
        )}
      </Items>
    </section>
  );
}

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
  const editable = writable && actor.role !== "dentist";
  const query = new URLSearchParams({ offset: String(offset) });
  if (dentist) query.set("dentistId", dentist);
  const rows = useResource<Patient[]>(
    search ? "/patients/search" : "/patients?" + query,
    search ? { search, offset, dentistId: dentist || null } : undefined,
  );
  const record = useResource<Detail>(id ? "/patients/" + id : null);
  const dentists = useResource<Entity[]>("/dentists");
  const plans = useResource<Entity[]>(editable ? "/insurance-plans" : null);
  function openPatient(patientId: string) {
    setId(patientId);
    setCreating(false);
    setMessage(undefined);
  }
  function saved(patientId: string, repeated: boolean) {
    setMessage(
      repeated
        ? "Paciente salvo. Este telefone também está em outro cadastro do dentista."
        : "Paciente salvo.",
    );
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
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
            />
          </label>
          {actor.role !== "dentist" ? (
            <label>
              Filtrar por dentista
              <select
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
              </select>
            </label>
          ) : null}
          <button>Buscar</button>
        </form>
        {editable ? (
          <button
            onClick={() => {
              setId(undefined);
              setCreating(true);
              setMessage(undefined);
            }}
          >
            Adicionar paciente
          </button>
        ) : null}
        {rows.pending ? <Wait /> : null}
        <Fault error={rows.error ?? dentists.error ?? plans.error} />
        <Items items={rows.data}>
          {(patients) => (
            <ul className="records">
              {patients.map((patient) => (
                <li key={patient.id}>
                  <button
                    className="link-button"
                    onClick={() => {
                      setId(patient.id);
                      setCreating(false);
                      setMessage(undefined);
                    }}
                  >
                    {patient.name}
                  </button>
                  <small>
                    {statuses[patient.state ?? ""]} {patient.cpfMasked ?? ""}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </Items>
        <div className="actions">
          {offset > 0 ? (
            <button
              className="secondary"
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              Página anterior
            </button>
          ) : null}
          {rows.data?.length === 50 ? (
            <button
              className="secondary"
              onClick={() => setOffset(offset + 50)}
            >
              Próxima página
            </button>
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
      {record.pending ? <Wait /> : null}
      <Fault error={record.error} />
      {record.data && id ? (
        <Card title={record.data.patient.name}>
          {editable ? (
            <PatientForm
              key={id}
              patient={record.data}
              plans={plans.data}
              admin={actor.role === "admin"}
              onSave={saved}
              onOpen={openPatient}
            />
          ) : (
            <p>
              {record.data.patient.phone ?? "Sem telefone"} ·{" "}
              {statuses[record.data.patient.state ?? ""]}
            </p>
          )}
          <Contacts
            key={id + "contacts"}
            path={"/patients/" + id + "/responsibles"}
            editable={editable}
          />
          {actor.role !== "reception" || actor.notesAccess ? (
            <Notes
              key={id + "notes"}
              path={"/patients/" + id + "/notes"}
              actor={actor}
              writable={writable}
              zone={zone}
            />
          ) : null}
          <History
            key={id + "history"}
            patient={record.data.patient}
            zone={zone}
          />
        </Card>
      ) : null}
      {record.error instanceof ApiError && record.error.status === 401 ? (
        <p>Entre novamente para continuar.</p>
      ) : null}
    </>
  );
}
