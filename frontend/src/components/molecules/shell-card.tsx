import { ReactNode } from "react";

export function ShellCard({
  title,
  subtitle,
  children,
  aside,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="rounded-[28px] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[var(--shadow)] backdrop-blur">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-[var(--font-serif)] text-2xl leading-tight text-[var(--foreground)]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{subtitle}</p>
          ) : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}
