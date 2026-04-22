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
    <article className="min-h-40 rounded-[24px] border border-[var(--line)] bg-white/75 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">{label}</p>
      <p className={`mt-3 text-3xl font-semibold leading-tight text-balance md:text-4xl ${tone}`}>{value}</p>
    </article>
  );
}
