"use client";

import { type FormEvent, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Fault,
  Field,
  FormDialog,
  FormLayout,
  Icon,
  IconButton,
  Input,
  Section,
  Toast,
} from "@/design-system";
import type { Unit } from "@/shared/api";
import { formatTime } from "@/shared/forms";
import { timeToMinutes } from "@/shared/lib";
import { deleteException, saveException } from "../api/clinic";
import type { Calendar } from "../model/schedule";
import { formatDay, today } from "../model/unit";

function ExceptionForm({
  path,
  onSaved,
}: {
  path: string;
  onSaved: () => void;
}) {
  const [day, setDay] = useState("");
  const [closed, setClosed] = useState(true);
  const [opens, setOpens] = useState("08:00");
  const [closes, setCloses] = useState("12:00");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    if (!closed && timeToMinutes(closes) <= timeToMinutes(opens))
      return setError(new Error("O fechamento deve ser depois da abertura."));
    setPending(true);
    try {
      await saveException(
        path,
        day,
        closed
          ? { opens: null, closes: null }
          : { opens: timeToMinutes(opens), closes: timeToMinutes(closes) },
      );
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormLayout
      label="Adicionar exceção"
      className="action-form"
      onSubmit={submit}
      busy={pending}
      disabled={pending}
      extra={<Fault error={error} />}
      actions={
        <Button type="submit" loading={pending} loadingLabel="Salvando…">
          Adicionar exceção
        </Button>
      }
    >
      <Field label="Data" required>
        {(control) => (
          <Input
            {...control}
            type="date"
            required
            min={today()}
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        )}
      </Field>
      <Checkbox
        label="Fechada o dia todo"
        checked={closed}
        onChange={(event) => setClosed(event.target.checked)}
      />
      {closed ? null : (
        <>
          <Field label="Abre" required>
            {(control) => (
              <Input
                {...control}
                type="time"
                required
                value={opens}
                onChange={(event) => setOpens(event.target.value)}
              />
            )}
          </Field>
          <Field label="Fecha" required>
            {(control) => (
              <Input
                {...control}
                type="time"
                required
                value={closes}
                onChange={(event) => setCloses(event.target.value)}
              />
            )}
          </Field>
        </>
      )}
    </FormLayout>
  );
}

/**
 * Datas em que a unidade foge do funcionamento semanal, como feriados ou dias
 * com horário reduzido. Valem para todos os dentistas da unidade.
 */
export function UnitExceptions({
  unit,
  calendar,
  editable,
  onChanged,
}: {
  unit: Unit;
  calendar?: Calendar;
  editable: boolean;
  onChanged: () => void;
}) {
  const path = "/units/" + unit.id;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [error, setError] = useState<Error>();
  const [notice, setNotice] = useState<{ id: number; text: string }>();
  const now = today();
  const upcoming = calendar?.exceptions.filter((row) => row.day >= now) ?? [];
  const past = (calendar?.exceptions.length ?? 0) - upcoming.length;
  const done = (text: string) => {
    setNotice((last) => ({ id: (last?.id ?? 0) + 1, text }));
    onChanged();
  };

  async function remove(day: string) {
    setError(undefined);
    setRemoving(day);
    try {
      await deleteException(path, day);
      done("Exceção removida.");
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      setRemoving(undefined);
    }
  }

  return (
    <Section
      title="Exceções"
      description="Feriados e datas com horário diferente. Valem para todos os dentistas da unidade."
      className="card"
      actions={
        editable ? (
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            <Icon name="mais" />
            Adicionar exceção
          </Button>
        ) : undefined
      }
    >
      <Fault error={error} />
      {calendar && !upcoming.length ? (
        <p className="muted">Nenhuma exceção pela frente.</p>
      ) : null}
      {upcoming.length ? (
        <ul className="exceptions">
          {upcoming.map((row) => (
            <li key={row.day}>
              <Icon name="agenda" />
              <span className="exceptions-day">{formatDay(row.day)}</span>
              {row.opens === null || row.closes === null ? (
                <Badge tone="danger">Fechada</Badge>
              ) : (
                <Badge tone="info">
                  {formatTime(row.opens)} – {formatTime(row.closes)}
                </Badge>
              )}
              {editable ? (
                <IconButton
                  label={"Remover exceção de " + formatDay(row.day)}
                  size="sm"
                  loading={removing === row.day}
                  disabled={!!removing}
                  onClick={() => void remove(row.day)}
                >
                  <Icon name="lixeira" />
                </IconButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {past > 0 ? (
        <p className="muted exceptions-past">
          {past === 1
            ? "1 exceção anterior a hoje não aparece na lista."
            : `${past} exceções anteriores a hoje não aparecem na lista.`}
        </p>
      ) : null}
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Adicionar exceção"
        description={`Para ${unit.name}. Se a data já tiver uma exceção, ela é substituída.`}
      >
        <ExceptionForm
          path={path}
          onSaved={() => {
            setAdding(false);
            done("Exceção adicionada.");
          }}
        />
      </FormDialog>
      {notice ? (
        <Toast key={notice.id} onDone={() => setNotice(undefined)}>
          {notice.text}
        </Toast>
      ) : null}
    </Section>
  );
}
