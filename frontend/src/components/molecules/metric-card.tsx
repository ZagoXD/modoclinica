export function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone: string;
}) {
  return (
    <article className="rounded-[24px] border border-[var(--line)] bg-white/75 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">{label}</p>
      <p className={`mt-3 text-4xl font-semibold ${tone}`}>{value}</p>
    </article>
  );
}
