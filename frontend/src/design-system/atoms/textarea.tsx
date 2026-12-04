import type { Ref, TextareaHTMLAttributes } from "react";
import { cx } from "@/shared/lib";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  invalid?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
};

export function Textarea({
  invalid,
  className,
  rows = 3,
  ...rest
}: TextareaProps) {
  return (
    <textarea
      className={cx("input", className)}
      rows={rows}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}
