import React from "react";

import { classNames } from "@/lib/utils";

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={classNames(
        "min-h-28 rounded-2xl border border-[var(--line)] bg-white/80 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition",
        "focus:border-[var(--accent)] focus:ring-4 focus:ring-[rgba(13,139,114,0.12)]",
        props.className,
      )}
    />
  );
}
