"use client";

import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { api } from "@/lib/modo-api";

export function useResource<T>(path: string | null, body?: object) {
  const [revision, setRevision] = useState(0);
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const key = path ? JSON.stringify([path, serialized, revision]) : null;
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>({
    key: "",
  });
  useEffect(() => {
    if (!path || !key) return;
    const request = new AbortController();
    api<T>(
      path,
      serialized ? "POST" : "GET",
      serialized ? JSON.parse(serialized) : undefined,
      request.signal,
    ).then(
      (data) => {
        if (!request.signal.aborted) setState({ key, data });
      },
      (error: Error) => {
        if (!request.signal.aborted) setState({ key, error });
      },
    );
    return () => request.abort();
  }, [key, path, serialized]);
  return {
    data: state.key === key ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    pending: Boolean(key && key !== state.key),
    reload: () => setRevision((value) => value + 1),
  };
}

export function Wait({ children = "Carregando…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="loading">
      <span aria-hidden="true" />
      {children}
    </p>
  );
}
export function Fault({ error }: { error?: Error }) {
  return error ? (
    <p role="alert" className="notice error">
      {error.message}
    </p>
  ) : null;
}
export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section className="card" aria-labelledby={heading}>
      <h2 id={heading}>{title}</h2>
      {children}
    </section>
  );
}
export function Items<T>({
  items,
  empty = "Nenhum registro.",
  children,
}: {
  items: T[] | undefined;
  empty?: string;
  children: (items: T[]) => ReactNode;
}) {
  if (!items) return null;
  return items.length ? children(items) : <p className="muted">{empty}</p>;
}

type Option = { value: string; label: string };
export type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "password"
    | "number"
    | "date"
    | "time"
    | "datetime-local"
    | "textarea"
    | "checkbox";
  options?: Option[];
  multiple?: boolean;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | "any";
  initial?: string | number | boolean | string[] | null;
};
export const options = <T extends { id: string; name: string }>(
  rows: T[] = [],
) => rows.map(({ id, name }) => ({ value: id, label: name }));
export const choices = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
export const field = (
  name: string,
  label: string,
  extra: Partial<Field> = {},
): Field => ({ name, label, ...extra });

function InputField({ config }: { config: Field }) {
  const id = useId();
  const { name, label, type, initial, required, min, max, step } = config;
  const value =
    typeof initial === "boolean" || Array.isArray(initial)
      ? undefined
      : (initial ?? undefined);
  if (type === "checkbox")
    return (
      <label className="checkbox" htmlFor={id}>
        <input
          id={id}
          name={name}
          type="checkbox"
          defaultChecked={Boolean(initial)}
          required={required}
        />{" "}
        {label}
      </label>
    );
  return (
    <label htmlFor={id}>
      {label}
      {config.options ? (
        <select
          id={id}
          name={name}
          required={required}
          multiple={config.multiple}
          defaultValue={
            config.multiple
              ? Array.isArray(initial)
                ? initial
                : []
              : String(value ?? "")
          }
        >
          {config.multiple ? null : <option value="">Selecione</option>}
          {config.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea
          id={id}
          name={name}
          defaultValue={value}
          required={required}
          rows={3}
        />
      ) : (
        <input
          id={id}
          name={name}
          type={type ?? "text"}
          defaultValue={value}
          required={required}
          min={min}
          max={max}
          step={step}
        />
      )}
    </label>
  );
}

export function ActionForm({
  title,
  fields,
  label = "Salvar",
  onSubmit,
  children,
  reset = false,
  disabled = false,
}: {
  title?: string;
  fields: Field[];
  label?: string;
  onSubmit: (form: FormData) => Promise<void>;
  children?: ReactNode;
  reset?: boolean;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setDone(false);
    setError(undefined);
    try {
      await onSubmit(new FormData(form));
      if (reset) form.reset();
      setDone(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure
          : new Error("Não foi possível concluir a operação."),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      aria-busy={pending}
      aria-label={title}
      className="action-form"
    >
      <fieldset disabled={pending || disabled}>
        <div className="form-grid">
          {fields.map((item) => (
            <InputField key={item.name} config={item} />
          ))}
        </div>
        {children}
        <button type="submit">{pending ? "Enviando…" : label}</button>
      </fieldset>
      <Fault error={error} />
      {done ? (
        <p role="status" className="notice">
          Operação concluída.
        </p>
      ) : null}
    </form>
  );
}
export const text = (data: FormData, key: string) =>
  String(data.get(key) ?? "");
export const nullable = (data: FormData, key: string) =>
  text(data, key) || null;
export const number = (data: FormData, key: string) => Number(text(data, key));
export const checked = (data: FormData, key: string) => data.has(key);
export const selected = (data: FormData, key: string) =>
  data.getAll(key).map(String);
export const timeToMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
