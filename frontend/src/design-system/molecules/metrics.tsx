import type { CSSProperties, ReactNode } from "react";

/** Indicadores: rótulo pequeno em cima e o número grande, em algarismos tabulares. */
export function Metrics({
  label,
  items,
}: {
  label: string;
  items: ReadonlyArray<{ label: string; value: ReactNode }>;
}) {
  return (
    <dl className="kpis" aria-label={label}>
      {items.map((item, index) => (
        <div
          key={item.label}
          className="kpi"
          style={{ "--i": index } as CSSProperties}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
