import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "@/shared/lib";

export type RadioProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  ref?: Ref<HTMLInputElement>;
};

export function Radio({ label, className, ...rest }: RadioProps) {
  return (
    <label className={cx("check", className)}>
      <input type="radio" {...rest} />
      <span>{label}</span>
    </label>
  );
}
