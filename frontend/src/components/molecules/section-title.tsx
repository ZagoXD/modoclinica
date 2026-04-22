export function SectionTitle({
  title,
  caption,
}: {
  title: string;
  caption: string;
}) {
  return (
    <header className="mb-4">
      <h3 className="text-lg font-semibold text-[var(--foreground)]">{title}</h3>
      <p className="text-sm text-[var(--muted)]">{caption}</p>
    </header>
  );
}
