import type { ReactNode } from "react";

export type Option = { value: string; label: string };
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
    | "checkbox"
    | "combobox";
  options?: Option[];
  multiple?: boolean;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | "any";
  initial?: string | number | boolean | string[] | null;
  /** Campo com busca: chamado depois de uma pausa na digitação. */
  onSearch?: (term: string) => void;
  /** Campo com busca: as opções ainda estão chegando. */
  loading?: boolean;
  /** Campo com busca: texto quando nada corresponde. */
  empty?: string;
  /** Explicação curta abaixo do campo. */
  hint?: ReactNode;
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

export const required = (name: string, label: string) =>
  field(name, label, { required: true });
export const email = (name: string, label: string) =>
  field(name, label, { type: "email", required: true });
