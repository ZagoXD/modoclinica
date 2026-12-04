import type { InputHTMLAttributes, Ref } from "react";
import { cx } from "@/shared/lib";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
};

export function Input({ invalid, className, ...rest }: InputProps) {
  return (
    <input
      className={cx("input", className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}
