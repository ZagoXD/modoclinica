/** Bloco de espera com a forma do conteúdo. É decorativo. */
export function Skeleton({
  width = "100%",
  height,
}: {
  width?: string;
  height?: string;
}) {
  return <span className="sk" style={{ width, height }} aria-hidden="true" />;
}

/** Linhas de espera anunciadas como carregamento. */
export function SkeletonText({
  lines = 3,
  label = "Carregando…",
}: {
  lines?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="sk-stack">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          width={index === lines - 1 && lines > 1 ? "60%" : "100%"}
        />
      ))}
    </div>
  );
}
