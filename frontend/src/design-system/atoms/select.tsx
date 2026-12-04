import type { Ref, SelectHTMLAttributes } from "react";
import { cx } from "@/shared/lib";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  invalid?: boolean;
  /** Opção vazia inicial, como "Selecione". Ignorada em seleção múltipla. */
  placeholder?: string;
  ref?: Ref<HTMLSelectElement>;
};

export function Select({
  invalid,
  placeholder,
  className,
  children,
  multiple,
  ...rest
}: SelectProps) {
  return (
    <span className={cx("select", multiple && "select-multiple")}>
      <select
        className={cx("input", className)}
        multiple={multiple}
        aria-invalid={invalid || undefined}
        {...rest}
      >
        {placeholder !== undefined && !multiple ? (
          <option value="">{placeholder}</option>
        ) : null}
        {children}
      </select>
    </span>
  );
}
