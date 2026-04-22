import { ReactNode } from "react";

import { classNames } from "@/lib/utils";

export function Label({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={classNames("flex flex-col gap-2 text-sm font-medium text-[var(--foreground)]", className)}>
      {children}
    </label>
  );
}
