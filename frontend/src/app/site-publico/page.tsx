import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SitePresentation } from "@/modules/clinica";
import { readPublicClinicSite } from "@/shared/api";
import { clinicSiteCandidate, clinicSiteHost } from "@/shared/lib";

const readSite = cache(async () => {
  const authority = (await headers()).get("host");
  const hostname = clinicSiteHost(authority) ?? clinicSiteCandidate(authority);
  if (!hostname) notFound();
  return (await readPublicClinicSite(hostname)) ?? notFound();
});

export async function generateMetadata(): Promise<Metadata> {
  const { hostname, content, indexable } = await readSite();
  const canonical = "https://" + hostname + "/";
  return {
    title: content.name,
    description: content.intro,
    alternates: { canonical },
    robots: { index: indexable, follow: indexable },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      title: content.name ?? undefined,
      description: content.intro ?? undefined,
      url: canonical,
    },
  };
}

export default async function ClinicSitePage() {
  const { content } = await readSite();
  return (
    <main className="page">
      <SitePresentation content={content} />
    </main>
  );
}
