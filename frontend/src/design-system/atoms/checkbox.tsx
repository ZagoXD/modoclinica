import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "@/shared/lib";

export type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  label: ReactNode;
  ref?: Ref<HTMLInputElement>;
};

export function Checkbox({ label, className, ...rest }: CheckboxProps) {
  return (
    <label className={cx("check", className)}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}
