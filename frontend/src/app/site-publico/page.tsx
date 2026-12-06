import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SitePresentation } from "@/modules/clinica";
import { readPublicClinicSite } from "@/shared/api";
import { clinicSiteHost } from "@/shared/lib";

const readSite = cache(async () => {
  const hostname = clinicSiteHost((await headers()).get("host"));
  if (!hostname) notFound();
  return (await readPublicClinicSite(hostname)) ?? notFound();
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
      <SitePresentation content={content} />
    </main>
  );
}
