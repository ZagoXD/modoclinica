import type { ApiSchema } from "@/shared/api";

export function SitePresentation({
  content,
  preview = false,
}: {
  content: ApiSchema<"ClinicSiteContent">;
  preview?: boolean;
}) {
  const Title = preview ? "h3" : "h1";
  const Subtitle = preview ? "h4" : "h2";

  const hidden = content.hiddenSections ?? [];

  return (
    <section
      className={content.layout === "clareza" ? "hero" : "card"}
      aria-label="Informações da clínica"
    >
      <Title>{content.name}</Title>
      {!hidden.includes("intro") ? <p>{content.intro}</p> : null}
      {content.services && !hidden.includes("services") ? (
        <section>
          <Subtitle>Serviços</Subtitle>
          <p>{content.services}</p>
        </section>
      ) : null}
      {content.address && !hidden.includes("address") ? (
        <section>
          <Subtitle>Endereço</Subtitle>
          <p>{content.address}</p>
        </section>
      ) : null}
      {content.phone && !hidden.includes("phone") ? (
        preview ? (
          <p>Telefone público {content.phone}</p>
        ) : (
          <a className="btn btn-primary" href={"tel:" + content.phone}>
            Falar com a clínica
          </a>
        )
      ) : null}
    </section>
  );
}
