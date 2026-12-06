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

/** Cartão de espera com título, descrição e linhas. Decorativo: fica dentro de um status. */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card sk-card" aria-hidden="true">
      <Skeleton width="14rem" height="1.25rem" />
      <Skeleton width="22rem" />
      <div className="sk-stack">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton
            key={index}
            width={index === lines - 1 && lines > 1 ? "60%" : "100%"}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Página em espera: cartões com a forma do conteúdo e, com `heading`, o título
 * e a descrição da página. Anunciada uma vez como carregamento.
 */
export function SkeletonPage({
  cards = 2,
  heading = false,
  label = "Carregando…",
}: {
  cards?: number;
  heading?: boolean;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="sk-page">
      {heading ? (
        <div className="sk-page-head" aria-hidden="true">
          <Skeleton width="18rem" height="2.25rem" />
          <Skeleton width="26rem" />
        </div>
      ) : null}
      {Array.from({ length: cards }, (_, index) => (
        <SkeletonCard key={index} lines={index === 0 ? 4 : 3} />
      ))}
    </div>
  );
}
