"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Combobox,
  Fault,
  Field,
  FormLayout,
  Input,
  PasswordInput,
  Select,
  Textarea,
} from "@/design-system";
import type { Field as FieldConfig } from "./fields";

function InputField({ config }: { config: FieldConfig }) {
  const {
    name,
    label,
    type,
    initial,
    required,
    min,
    max,
    step,
    options,
    multiple,
    onSearch,
    loading,
    empty,
  } = config;
  const value =
    typeof initial === "boolean" || Array.isArray(initial)
      ? undefined
      : (initial ?? undefined);
  if (type === "checkbox")
    return (
      <Checkbox
        name={name}
        label={label}
        defaultChecked={Boolean(initial)}
        required={required}
      />
    );
  return (
    <Field label={label} required={required} hint={config.hint}>
      {(control) =>
        type === "combobox" || (options && !multiple) ? (
          <Combobox
            {...control}
            name={name}
            options={options}
            defaultValue={String(value ?? "")}
            loading={loading}
            onSearch={onSearch}
            empty={empty}
            placeholder={onSearch ? "Digite para buscar" : undefined}
          />
        ) : options ? (
          <Select
            {...control}
            name={name}
            multiple={multiple}
            placeholder="Selecione"
            defaultValue={
              multiple
                ? Array.isArray(initial)
                  ? initial
                  : []
                : String(value ?? "")
            }
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        ) : type === "password" ? (
          <PasswordInput {...control} name={name} defaultValue={value} />
        ) : type === "textarea" ? (
          <Textarea {...control} name={name} defaultValue={value} />
        ) : (
          <Input
            {...control}
            name={name}
            type={type ?? "text"}
            defaultValue={value}
            min={min}
            max={max}
            step={step}
          />
        )
      }
    </Field>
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
  successMessage = "Operação concluída.",
}: {
  title?: string;
  fields: FieldConfig[];
  label?: string;
  onSubmit: (form: FormData) => Promise<void>;
  children?: ReactNode;
  reset?: boolean;
  disabled?: boolean;
  successMessage?: ReactNode;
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
    <FormLayout
      label={title}
      onSubmit={submit}
      busy={pending}
      disabled={pending || disabled}
      className="action-form"
      extra={
        <>
          {children}
          {/* O retorno fica antes da ação, visível também no rodapé fixo do modal. */}
          <Fault error={error} />
          {done ? <Alert tone="success">{successMessage}</Alert> : null}
        </>
      }
      actions={
        <Button type="submit" loading={pending} loadingLabel="Enviando…">
          {label}
        </Button>
      }
    >
      {fields.map((item) => (
        <InputField key={item.name} config={item} />
      ))}
    </FormLayout>
  );
}
