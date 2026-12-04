"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Fault } from "@/design-system";
import type { Field } from "./fields";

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
