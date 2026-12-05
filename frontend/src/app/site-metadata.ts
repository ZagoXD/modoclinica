import type { Metadata } from "next";

export const siteTitle = "Modo Clínica";
export const siteDescription =
  "Gestão para clínicas odontológicas com agenda, pacientes, procedimentos e preços.";
export const publicRoutes = ["/", "/privacidade", "/termos"] as const;

export function publicOrigin(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.href !== url.origin + "/")
      return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function publicMetadata(
  path: (typeof publicRoutes)[number],
  title: string,
  description: string,
): Metadata {
  const origin = publicOrigin(process.env.MODO_PUBLIC_SITE_URL);
  const metadata: Metadata = {
    title,
    description,
    robots: { index: Boolean(origin), follow: Boolean(origin) },
  };
  if (origin) {
    const canonical = origin + path;
    metadata.alternates = { canonical };
    metadata.openGraph = {
      type: "website",
      locale: "pt_BR",
      siteName: siteTitle,
      title,
      description,
      url: canonical,
      images: [
        {
          url: origin + "/brand/clinica.webp",
          width: 1240,
          height: 930,
          alt: "Profissional em um consultório odontológico",
        },
      ],
    };
  }
  return metadata;
}
