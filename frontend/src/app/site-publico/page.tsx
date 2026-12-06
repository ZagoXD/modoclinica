import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { ApiSchema } from "@/shared/api";
import { clinicSiteHost } from "@/shared/lib/clinic-site-host";

const origins = new Set([
  "http://api:8080",
  "https://api:8443",
  "http://localhost:8080",
]);
const readSite = cache(async () => {
  const hostname = clinicSiteHost((await headers()).get("host"));
  const apiOrigin = process.env.INTERNAL_API_URL ?? "http://localhost:8080";
  if (!hostname || !origins.has(apiOrigin)) notFound();
  const resource = new URL(
    "/api/v1/public/clinic-sites/" + encodeURIComponent(hostname),
    apiOrigin,
  );
  const response = await fetch(resource, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) notFound();
  return (await response.json()) as ApiSchema<"PublishedClinicSite">;
});

export async function generateMetadata(): Promise<Metadata> {
  const { hostname, content } = await readSite();
  return {
    title: content.name,
    description: content.intro,
    alternates: { canonical: "https://" + hostname },
    robots: { index: false, follow: false },
  };
}

export default async function ClinicSitePage() {
  const { content } = await readSite();
  return (
    <main className="page">
      <section
        className={content.layout === "clareza" ? "hero" : "card"}
        aria-label="Informações da clínica"
      >
        <h1>{content.name}</h1>
        <p>{content.intro}</p>
        {content.services ? (
          <section>
            <h2>Serviços</h2>
            <p>{content.services}</p>
          </section>
        ) : null}
        {content.address ? (
          <section>
            <h2>Endereço</h2>
            <p>{content.address}</p>
          </section>
        ) : null}
        {content.phone ? (
          <a className="btn btn-primary" href={"tel:" + content.phone}>
            Falar com a clínica
          </a>
        ) : null}
      </section>
    </main>
  );
}
